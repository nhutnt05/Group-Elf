// P4.3 — "Try it now" web chat: same ingest path, web outbox delivery,
// rate limits, demo-only access, and the Wrapped card plumbing.
import rateLimiterTest from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "./test.setup";

const photon = vi.hoisted(() => ({ sendText: vi.fn(async () => {}) }));
vi.mock("../convex/adapters/photon", () => ({ sendText: photon.sendText, readAttachment: vi.fn() }));

const newT = () => {
  const t = convexTest(schema, modules);
  rateLimiterTest.register(t);
  return t;
};
type T = ReturnType<typeof newT>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-20T05:00:00Z")); // 12:00 ICT, outside quiet hours
  vi.stubEnv("PUBLIC_APP_URL", "https://groupelf.test");
  photon.sendText.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const CLIENT = "browser_abcdefghijklmnop";
let seq = 0;
const nextId = () => `msg_${String(++seq).padStart(16, "0")}`;

async function demo(t: T) {
  await t.mutation(internal.demo.seed, {});
  const feed = await t.query(api.webChat.feed, {});
  if (!feed) throw new Error("no demo feed");
  const byName = Object.fromEntries(feed.people.map((p) => [p.name, p.id]));
  return { feed, byName };
}

async function send(t: T, memberId: string, text?: string, extra: { audioStorageId?: Id<"_storage">; clientId?: string } = {}) {
  return await t.mutation(api.webChat.send, {
    clientId: extra.clientId ?? CLIENT,
    clientMessageId: nextId(),
    memberId,
    text,
    audioStorageId: extra.audioStorageId,
  });
}

describe("webChat", () => {
  test("feed offers 3 pretend people, display names only, nothing else", async () => {
    const t = newT();
    const { feed } = await demo(t);
    expect(feed.people.map((p) => p.name)).toEqual(["Emma", "Leo", "Mom"]);
    expect(Object.keys(feed.people[0]).sort()).toEqual(["id", "name"]);
    expect(JSON.stringify(feed)).not.toMatch(/demo:|offline:|senderHash/);
    expect(feed.entries).toEqual([]);
  });

  test("no demo group (mid-reset) → null feed and a polite refusal", async () => {
    const t = newT();
    expect(await t.query(api.webChat.feed, {})).toBeNull();
    const r = await send(t, "whatever", "@elf hi");
    expect(r).toMatchObject({ ok: false, reason: expect.stringContaining("reset") });
  });

  test("a message takes the same ingest path: stored, queued for the agent, shown pending", async () => {
    const t = newT();
    const { byName } = await demo(t);
    const r = await send(t, byName.Emma, "  @elf Mom wants a red scarf, around $60 https://shop.test/scarf  ");
    expect(r).toEqual({ ok: true, status: "queued" });
    const msgs = await t.run(async (ctx) => await ctx.db.query("messages").collect());
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({
      kind: "text",
      text: "@elf Mom wants a red scarf, around $60 https://shop.test/scarf",
      urls: ["https://shop.test/scarf"],
      status: "queued",
    });
    expect(msgs[0].photonMessageId).toMatch(/^web:/);
    const feed = await t.query(api.webChat.feed, {});
    expect(feed!.entries).toHaveLength(1);
    expect(feed!.entries[0]).toMatchObject({ from: "member", name: "Emma", pending: true, voice: false });
    // No Photon "typing…" for the web group: it has no iMessage chat.
    const c = await t.mutation(internal.agent.data.begin, { messageId: msgs[0]._id });
    expect(c).not.toBeNull();
    expect(c!.typingSpaceId).toBeUndefined();
  });

  test("same clientMessageId twice → one message", async () => {
    const t = newT();
    const { byName } = await demo(t);
    const args = { clientId: CLIENT, clientMessageId: nextId(), memberId: byName.Leo, text: "@elf hi" };
    expect(await t.mutation(api.webChat.send, args)).toEqual({ ok: true, status: "queued" });
    expect(await t.mutation(api.webChat.send, args)).toEqual({ ok: true, status: "duplicate" });
  });

  test("only the demo's pretend people can speak; ids are checked", async () => {
    const t = newT();
    const { byName } = await demo(t);
    const grandma = await t.run(async (ctx) => (await ctx.db.query("members").collect()).find((m) => m.displayName === "Grandma")!._id);
    expect(await send(t, grandma, "@elf hi")).toMatchObject({ ok: false });
    expect(await send(t, "not-an-id", "@elf hi")).toMatchObject({ ok: false });
    expect(await send(t, byName.Emma, "@elf hi", { clientId: "short" })).toMatchObject({ ok: false });
    expect(await send(t, byName.Emma, "   ")).toMatchObject({ ok: false });

    // A member of a real group can't be used from the web chat.
    const real = await t.run(async (ctx) => {
      const groupId = await ctx.db.insert("groups", {
        photonSpaceId: "real-chat", name: "Real", currency: "VND", minorDigits: 0, shareToken: "x".repeat(24),
        locale: "vi", channel: "imessage", timezone: "Asia/Ho_Chi_Minh", paused: false, quietStartHour: 22,
        quietEndHour: 8, isDemo: false, createdAt: Date.now(),
      });
      return await ctx.db.insert("members", { groupId, senderHash: "demo:0", displayName: "X", aliases: [], isBot: false, joinedAt: 0 });
    });
    expect(await send(t, real, "@elf hi")).toMatchObject({ ok: false });
    expect(await t.run(async (ctx) => (await ctx.db.query("messages").collect()).length)).toBe(0);
  });

  test("rate limit: 20 messages per 10 minutes per browser, then a retry time", async () => {
    const t = newT();
    const { byName } = await demo(t);
    for (let i = 0; i < 20; i++) expect((await send(t, byName.Emma, `hello ${i}`)).ok).toBe(true);
    const r = await send(t, byName.Emma, "one more");
    expect(r).toMatchObject({ ok: false, reason: expect.stringContaining("20 per 10 minutes") });
    expect(r.ok === false && r.retryAfter).toBeGreaterThan(0);
    // Another browser is not affected.
    expect((await send(t, byName.Emma, "hi", { clientId: "other_browser_123456" })).ok).toBe(true);
    // Ten minutes later it works again.
    vi.advanceTimersByTime(10 * 60 * 1000 + 1);
    expect((await send(t, byName.Emma, "back")).ok).toBe(true);
  });

  test("replies to the web group are delivered to the feed, never to Photon", async () => {
    const t = newT();
    const { byName } = await demo(t);
    await send(t, byName.Emma, "@elf who owes what?");
    const messageId = await t.run(async (ctx) => (await ctx.db.query("messages").first())!._id);
    await t.mutation(internal.agent.data.finish, { messageId, status: "done", reply: "Leo → Emma $30.00" });
    const row = await t.run(async (ctx) => (await ctx.db.query("outbox").first())!);
    await t.action(internal.outboxSend.send, { outboxId: row._id });
    expect(photon.sendText).not.toHaveBeenCalled();
    expect((await t.run(async (ctx) => await ctx.db.get("outbox", row._id)))!.status).toBe("sent");
    const feed = await t.query(api.webChat.feed, {});
    expect(feed!.entries.map((e) => [e.from, e.text])).toEqual([
      ["member", "@elf who owes what?"],
      ["elf", "Leo → Emma $30.00"],
    ]);
  });

  test("iMessage groups still go through Photon", async () => {
    const t = newT();
    await t.mutation(internal.messages.ingest, {
      photonSpaceId: "chat-guid", photonMessageId: "p1", senderHash: "h1", kind: "text", text: "hello", urls: [],
    });
    const row = await t.run(async (ctx) => (await ctx.db.query("outbox").first())!); // the welcome
    await t.action(internal.outboxSend.send, { outboxId: row._id });
    expect(photon.sendText).toHaveBeenCalledWith("chat-guid", expect.any(String));
  });

  test("@elf forget me is refused in the demo (pretend people stay)", async () => {
    const t = newT();
    const { byName } = await demo(t);
    expect(await send(t, byName.Leo, "@elf forget me")).toEqual({ ok: true, status: "command" });
    const members = await t.run(async (ctx) => await ctx.db.query("members").collect());
    expect(members.find((m) => m.displayName === "Leo")!.senderHash).toBe("demo:1");
    const out = await t.run(async (ctx) => await ctx.db.query("outbox").collect());
    expect(out.map((o) => o.text).join(" ")).toContain("demo");
  });

  test("voice note: uploaded audio becomes an audio message for AssemblyAI", async () => {
    const t = newT();
    const { byName } = await demo(t);
    const up = await t.mutation(api.webChat.generateUploadUrl, { clientId: CLIENT });
    expect(up.ok).toBe(true);
    const audio = await t.run(async (ctx) => await ctx.storage.store(new Blob(["opus"], { type: "audio/webm" })));
    expect(await send(t, byName.Mom, undefined, { audioStorageId: audio })).toEqual({ ok: true, status: "queued" });
    const msg = await t.run(async (ctx) => (await ctx.db.query("messages").first())!);
    expect(msg).toMatchObject({ kind: "audio", audioStorageId: audio, status: "queued" });
    const feed = await t.query(api.webChat.feed, {});
    expect(feed!.entries[0]).toMatchObject({ voice: true, text: "🎙️ Voice note", pending: true });
  });

  test("a non-audio upload is refused and deleted", async () => {
    const t = newT();
    const { byName } = await demo(t);
    const file = await t.run(async (ctx) => await ctx.storage.store(new Blob(["<html>"], { type: "text/html" })));
    expect(await send(t, byName.Emma, undefined, { audioStorageId: file })).toMatchObject({ ok: false });
    expect(await t.run(async (ctx) => await ctx.db.system.get("_storage", file))).toBeNull();
  });

  test("demo.reset wipes the chat history (messages and outbox)", async () => {
    const t = newT();
    const { byName } = await demo(t);
    await send(t, byName.Emma, "@elf forget me");
    expect(await t.run(async (ctx) => (await ctx.db.query("outbox").collect()).length)).toBeGreaterThan(0);
    await t.mutation(internal.demo.reset, {});
    expect(await t.run(async (ctx) => (await ctx.db.query("outbox").collect()).length)).toBe(0);
    expect((await t.query(api.webChat.feed, {}))!.entries).toEqual([]);
  });
});

describe("wrapped", () => {
  async function demoGroup(t: T) {
    await t.mutation(internal.demo.seed, {});
    return await t.run(async (ctx) => {
      const g = (await ctx.db.query("groups").first())!;
      const m = (await ctx.db.query("members").first())!;
      return { groupId: g._id, speakerId: m._id };
    });
  }

  test("off without TREG_TOKEN", async () => {
    const t = newT();
    const ids = await demoGroup(t);
    expect(await t.mutation(internal.wrapped.request, ids)).toMatchObject({ ok: false, message: expect.stringContaining("switched on") });
  });

  test("request is capped (demo: 20 an hour)", async () => {
    vi.stubEnv("TREG_TOKEN", "test-token");
    const t = newT();
    const ids = await demoGroup(t);
    for (let i = 0; i < 20; i++) expect((await t.mutation(internal.wrapped.request, ids)).ok).toBe(true);
    expect((await t.mutation(internal.wrapped.request, ids)).ok).toBe(false);
  });

  test("save counts the numbers in code; the board shows them with the picture", async () => {
    const t = newT();
    const { groupId } = await demoGroup(t);
    const storageId = await t.run(async (ctx) => await ctx.storage.store(new Blob(["img"], { type: "image/webp" })));
    await t.mutation(internal.wrapped.save, { groupId, storageId, model: "replicate.image-gen.flux-schnell", requestKey: "k1" });
    const card = await t.query(api.board.wrapped, { shareToken: "demo" });
    expect(card).not.toBeNull();
    expect(card!.imageUrl).toEqual(expect.any(String));
    // Seed: 1 claimed wish, 0 bought, 1 event; transfers from 3 expenses.
    expect(card!.stats).toMatchObject({ giftsClaimed: 1, giftsBought: 0, events: 1 });
    expect(card!.stats.settledTransfers).toBeGreaterThan(0);
    const out = await t.run(async (ctx) => await ctx.db.query("outbox").collect());
    expect(out.map((o) => o.text).join(" ")).toContain("https://groupelf.test/g/demo");
    expect(await t.query(api.board.wrapped, { shareToken: "nope" })).toBeNull();
  });
});
