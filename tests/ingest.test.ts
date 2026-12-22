// P2.1 — ingest, outbox, privacy commands (docs/02 §4, §4.1, §6).
// Scheduled functions never run here (fake timers, never advanced): the
// outbox send is a Node action that would call Photon.
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "./test.setup";
import { open, senderHash } from "../convex/lib/crypto";
import { forgotNotice, pausedNotice, resumedNotice } from "../convex/lib/notices";

const PAUSED_NOTICE = pausedNotice("en");
const RESUMED_NOTICE = resumedNotice("en");
const FORGOT_NOTICE = forgotNotice("en");
import { computeBalances, settleUp } from "../convex/lib/settle";
import { spectrumSignature } from "../convex/lib/spectrumSignature";
import { MAX_ATTEMPTS } from "../convex/outbox";

const HASH_SECRET = "test-sender-hash-secret";
const WEBHOOK_SECRET = "test-webhook-secret";
const APP_URL = "https://groupelf.test";
const SPACE = "chat-guid-family";
const PHONES = ["+84901234567", "+84907654321", "+84909998887"];
const DM_SPACE = (phone: string) => `any;-;${phone}`;

const newT = () => convexTest(schema, modules);
type T = ReturnType<typeof newT>;

// convex-test moves the clock 1 ms per transaction, so "now" is approximate.
const expectNear = (actual: number | undefined, expected: number) => {
  expect(actual).toBeTypeOf("number");
  expect(Math.abs(actual! - expected)).toBeLessThan(50);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-19T05:00:00Z")); // 12:00 in Ho Chi Minh City
  vi.stubEnv("SENDER_HASH_SECRET", HASH_SECRET);
  vi.stubEnv("SPECTRUM_WEBHOOK_SECRET", WEBHOOK_SECRET);
  vi.stubEnv("PUBLIC_APP_URL", APP_URL);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

let seq = 0;
async function say(t: T, phone: string, text: string, photonMessageId = `m${++seq}`) {
  return await t.mutation(internal.messages.ingest, {
    photonSpaceId: SPACE,
    photonMessageId,
    senderHash: await senderHash(HASH_SECRET, phone),
    kind: "text",
    text,
    urls: [],
  });
}

async function all<N extends "groups" | "members" | "messages" | "outbox" | "activity" | "dmEvents">(t: T, table: N) {
  return await t.run(async (ctx) => await ctx.db.query(table).collect());
}

async function onlyGroup(t: T) {
  const groups = await all(t, "groups");
  expect(groups).toHaveLength(1);
  return groups[0];
}

/** Every row of every table, as one string. */
async function dumpAll(t: T): Promise<string> {
  return await t.run(async (ctx) => {
    const out: Record<string, unknown[]> = {};
    for (const name of Object.keys(schema.tables) as Array<keyof typeof schema.tables>) {
      out[name] = await ctx.db.query(name).collect();
    }
    return JSON.stringify(out);
  });
}

async function signedFetch(t: T, payload: unknown, opts: { secret?: string; ts?: number } = {}) {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload);
  const ts = String(opts.ts ?? Math.floor(Date.now() / 1000));
  const signature = await spectrumSignature(opts.secret ?? WEBHOOK_SECRET, ts, new TextEncoder().encode(body));
  return await t.fetch("/photon/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Spectrum-Timestamp": ts,
      "X-Spectrum-Signature": signature,
      "X-Spectrum-Webhook-Id": "wh_test",
    },
    body,
  });
}

function wirePayload(o: { id: string; phone: string; text?: string; dm?: boolean; content?: unknown }) {
  return {
    event: "messages",
    space: { id: o.dm ? DM_SPACE(o.phone) : SPACE, platform: "iMessage", type: o.dm ? "dm" : "group", phone: "shared" },
    message: {
      id: o.id,
      direction: "inbound",
      timestamp: new Date().toISOString(),
      sender: { id: o.phone },
      content: o.content ?? { type: "text", text: o.text ?? "" },
    },
  };
}

describe("ingest — first message", () => {
  test("creates the group with spec defaults, a member, a queued message and a welcome with the board link", async () => {
    const t = newT();
    expect(await say(t, PHONES[0], "hi all")).toEqual({ status: "queued" });

    const group = await onlyGroup(t);
    expect(group).toMatchObject({ currency: "USD", minorDigits: 2, locale: "en", timezone: "America/New_York", paused: false });
    expect(group.shareToken).toMatch(/^[A-Za-z0-9_-]{24,}$/);
    expect(group.welcomedAt).toBeTypeOf("number");

    const [member] = await all(t, "members");
    expect(member.displayName).toBe("Member 1");

    const [msg] = await all(t, "messages");
    expect(msg).toMatchObject({ status: "queued", text: "hi all", isDm: false });

    const outbox = await all(t, "outbox");
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ kind: "system", status: "pending", target: { kind: "space", spaceId: SPACE } });
    expect(outbox[0].text).toContain(`${APP_URL}/g/${group.shareToken}`);
  });

  test("the queued message is handed to the agent (internal.agent.process.run)", async () => {
    const t = newT();
    await say(t, PHONES[0], "hi");
    const [msg] = await all(t, "messages");
    // Agent steps themselves are covered in agent.test.ts.
    const ctx = await t.mutation(internal.agent.data.begin, { messageId: msg._id });
    expect(ctx).toMatchObject({ text: "hi", speaker: "Member 1" });
  });
});

describe("idempotency", () => {
  test("the same Photon message id twice stores one message and one welcome", async () => {
    const t = newT();
    expect(await say(t, PHONES[0], "hello", "dup-1")).toEqual({ status: "queued" });
    expect(await say(t, PHONES[0], "hello", "dup-1")).toEqual({ status: "duplicate" });
    expect(await all(t, "messages")).toHaveLength(1);
    expect(await all(t, "outbox")).toHaveLength(1);
    expect(await all(t, "groups")).toHaveLength(1);
    expect(await all(t, "members")).toHaveLength(1);
  });

  test("a redelivered command replies once", async () => {
    const t = newT();
    await say(t, PHONES[0], "@elf privacy", "cmd-1");
    await say(t, PHONES[0], "@elf privacy", "cmd-1");
    const replies = (await all(t, "outbox")).filter((r) => r.dedupeKey === "cmd:cmd-1");
    expect(replies).toHaveLength(1);
  });

  test("a redelivered webhook is acknowledged and not stored twice", async () => {
    const t = newT();
    const payload = wirePayload({ id: "wh-1", phone: PHONES[0], text: "hi" });
    expect((await signedFetch(t, payload)).status).toBe(200);
    expect((await signedFetch(t, payload)).status).toBe(200);
    expect(await all(t, "messages")).toHaveLength(1);
  });

  test("each new sender becomes the next member", async () => {
    const t = newT();
    for (const p of PHONES) await say(t, p, "hi");
    await say(t, PHONES[0], "again");
    expect((await all(t, "members")).map((m) => m.displayName)).toEqual(["Member 1", "Member 2", "Member 3"]);
  });
});

describe("privacy", () => {
  test("the public board query returns display names only", async () => {
    const t = newT();
    for (const p of PHONES) await say(t, p, "hi");
    const group = await onlyGroup(t);

    const board = await t.query(api.board.getGroup, { shareToken: group.shareToken });
    expect(board).not.toBeNull();
    expect(Object.keys(board!).sort()).toEqual(["currency", "isDemo", "locale", "members", "name", "paused", "timezone"]);
    for (const m of board!.members) expect(Object.keys(m).sort()).toEqual(["displayName", "id"]);
    const json = JSON.stringify(board);
    expect(json).not.toContain("senderHash");
    expect(json).not.toContain("dmSpaceId");
    expect(json).not.toContain(group.photonSpaceId);
    for (const m of await all(t, "members")) expect(json).not.toContain(m.senderHash);

    expect(await t.query(api.board.getGroup, { shareToken: "not-a-real-token-xxxxxxx" })).toBeNull();
  });

  test("no raw phone number or DM space id is stored anywhere (group + DM via the webhook)", async () => {
    const t = newT();
    let n = 0;
    for (const p of PHONES) {
      expect((await signedFetch(t, wirePayload({ id: `g${++n}`, phone: p, text: "@elf hi" }))).status).toBe(200);
      expect((await signedFetch(t, wirePayload({ id: `d${++n}`, phone: p, text: "hello", dm: true }))).status).toBe(200);
    }
    const dump = await dumpAll(t);
    for (const p of PHONES) {
      expect(dump).not.toContain(p);
      expect(dump).not.toContain(p.slice(1)); // without the +
      expect(dump).not.toContain(DM_SPACE(p));
    }
    expect(dump).not.toContain("dmSpaceId");

    // The DM reply target is sealed, and only the secret opens it.
    const dmRows = (await all(t, "outbox")).filter((r) => r.target.kind === "dm");
    expect(dmRows).toHaveLength(PHONES.length);
    const opened = await Promise.all(dmRows.map((r) => (r.target.kind === "dm" ? open(HASH_SECRET, r.target.sealed) : "")));
    expect(opened.sort()).toEqual(PHONES.map(DM_SPACE).sort());
    expect(await all(t, "dmEvents")).toHaveLength(PHONES.length);
  });
});

describe("pause / resume", () => {
  test("@elf stop pauses; nothing new is stored; privacy and start still work", async () => {
    const t = newT();
    await say(t, PHONES[0], "hi");
    expect(await say(t, PHONES[1], "@elf dừng")).toEqual({ status: "command" });
    expect((await onlyGroup(t)).paused).toBe(true);
    expect((await all(t, "outbox")).map((r) => r.text)).toContain(PAUSED_NOTICE);

    const before = (await all(t, "messages")).length;
    expect(await say(t, PHONES[0], "@elf add a scarf for mom")).toEqual({ status: "paused" });
    expect(await say(t, PHONES[2], "anyone there?")).toEqual({ status: "paused" });
    expect(await say(t, PHONES[0], "@elf stop")).toEqual({ status: "paused" });
    expect(await all(t, "messages")).toHaveLength(before);
    expect(await all(t, "members")).toHaveLength(2); // the third phone was not added while paused

    expect(await say(t, PHONES[0], "@elf privacy")).toEqual({ status: "command" });
    expect(await say(t, PHONES[0], "@elf start")).toEqual({ status: "command" });
    expect((await onlyGroup(t)).paused).toBe(false);
    expect((await all(t, "outbox")).map((r) => r.text)).toContain(RESUMED_NOTICE);
    expect(await say(t, PHONES[0], "@elf add a scarf for mom")).toEqual({ status: "queued" });
  });

  test("commands are stored without their text; repeating stop does not re-notify", async () => {
    const t = newT();
    await say(t, PHONES[0], "@elf stop");
    const cmdRow = (await all(t, "messages"))[0];
    expect(cmdRow.status).toBe("done");
    expect(cmdRow.text).toBeUndefined();
    await t.mutation(internal.groups.pause, { groupId: cmdRow.groupId });
    expect((await all(t, "outbox")).filter((r) => r.text === PAUSED_NOTICE)).toHaveLength(1);
  });

  test("commands need the mention in a group", async () => {
    const t = newT();
    expect(await say(t, PHONES[0], "stop")).toEqual({ status: "queued" });
    expect((await onlyGroup(t)).paused).toBe(false);
  });

  test("internal pause/resume report whether they changed anything", async () => {
    const t = newT();
    await say(t, PHONES[0], "hi");
    const { _id: groupId } = await onlyGroup(t);
    expect(await t.mutation(internal.groups.resume, { groupId })).toBe(false);
    expect(await t.mutation(internal.groups.pause, { groupId })).toBe(true);
    expect(await t.mutation(internal.groups.resume, { groupId })).toBe(true);
  });
});

describe("forget me", () => {
  async function seedFamily(t: T) {
    for (const p of PHONES) await say(t, p, "hi");
    const group = await onlyGroup(t);
    const [a, b, c] = await all(t, "members");
    await t.run(async (ctx) => {
      const now = Date.now();
      const base = { groupId: group._id, deleted: false, createdAt: now };
      await ctx.db.insert("expenses", { ...base, paidByMemberId: a._id, amountMinor: 300_001, description: "dinner", splitAmong: [] });
      await ctx.db.insert("expenses", { ...base, paidByMemberId: b._id, amountMinor: 100_000, description: "taxi", splitAmong: [a._id, b._id] });
      await ctx.db.insert("expenses", { ...base, paidByMemberId: c._id, amountMinor: 50_000, description: "cake", splitAmong: [a._id, c._id] });
      const own = await ctx.db.insert("wishlistItems", {
        groupId: group._id, forMemberId: a._id, addedByMemberId: a._id, title: "secret wish", status: "open", createdAt: now,
      });
      const watch = await ctx.db.insert("priceWatches", { itemId: own, url: "https://tiki.vn/x", active: true });
      await ctx.db.insert("priceSnapshots", { watchId: watch, priceMinor: 1000, checkedAt: now });
      await ctx.db.insert("wishlistItems", {
        groupId: group._id, forMemberId: a._id, addedByMemberId: b._id, title: "gift from B", status: "open", createdAt: now,
      });
      await ctx.db.insert("memories", { groupId: group._id, aboutMemberId: a._id, fact: "likes red", createdAt: now });
      const [msgA] = await ctx.db.query("messages").withIndex("by_member", (q) => q.eq("memberId", a._id)).collect();
      await ctx.db.insert("agentRuns", {
        messageId: msgA._id, input: "hi", toolCalls: [{ name: "x", args: "{}", ok: true }], reply: "hello", model: "m", latencyMs: 1, createdAt: now,
      });
    });
    return { group, a, b, c };
  }

  async function balances(t: T, groupId: Id<"groups">) {
    return await t.run(async (ctx) => {
      const expenses = await ctx.db.query("expenses").withIndex("by_group", (q) => q.eq("groupId", groupId)).collect();
      const members = await ctx.db.query("members").withIndex("by_group", (q) => q.eq("groupId", groupId)).collect();
      const map = computeBalances(
        expenses.map((e) => ({ paidByMemberId: e.paidByMemberId as string, amountMinor: e.amountMinor, splitAmong: e.splitAmong as string[], deleted: e.deleted })),
        members.filter((m) => !m.isBot).map((m) => m._id as string),
      );
      return [...map]; // a Map is not a Convex value
    });
  }

  test("deletes what was said and wished, keeps expenses, and balances still settle exactly", async () => {
    const t = newT();
    const { group, a } = await seedFamily(t);
    const before = await balances(t, group._id);

    expect(await say(t, PHONES[0], "@elf xoá tôi")).toEqual({ status: "command" });

    const after = new Map(await balances(t, group._id));
    expect([...after]).toEqual(before); // every balance unchanged, to the đồng
    expect([...after.values()].reduce((s, x) => s + x, 0)).toBe(0);
    const transfers = settleUp(after);
    const settled = new Map(after);
    for (const tr of transfers) {
      settled.set(tr.from, settled.get(tr.from)! + tr.amountMinor);
      settled.set(tr.to, settled.get(tr.to)! - tr.amountMinor);
    }
    expect([...settled.values()].every((x) => x === 0)).toBe(true);

    const forgotten = await t.run(async (ctx) => await ctx.db.get("members", a._id));
    expect(forgotten).toMatchObject({ displayName: "Former member", aliases: [] });
    expect(forgotten!.senderHash).toMatch(/^forgotten:/);

    const dump = await dumpAll(t);
    expect(dump).not.toContain("secret wish");
    expect(dump).not.toContain("likes red");
    expect(dump).not.toContain(a.senderHash);
    expect(dump).toContain("gift from B"); // added by someone else: kept
    const msgsA = await t.run(async (ctx) => await ctx.db.query("messages").withIndex("by_member", (q) => q.eq("memberId", a._id)).collect());
    expect(msgsA.every((m) => m.text === undefined)).toBe(true);
    const [run] = await t.run(async (ctx) => await ctx.db.query("agentRuns").collect());
    expect(run).toMatchObject({ input: "[forgotten]", toolCalls: [] });
    expect(run.reply).toBeUndefined();
    expect(await t.run(async (ctx) => await ctx.db.query("priceWatches").collect())).toHaveLength(0);
    expect(await t.run(async (ctx) => await ctx.db.query("priceSnapshots").collect())).toHaveLength(0);
    expect((await all(t, "outbox")).map((r) => r.text)).toContain(FORGOT_NOTICE);

    // Forgetting twice is a no-op; writing again starts a fresh member.
    expect(await t.mutation(internal.members.forget, { memberId: a._id })).toBe(false);
    expect(await say(t, PHONES[0], "hi again")).toEqual({ status: "queued" });
    expect((await all(t, "members")).map((m) => m.displayName)).toEqual(["Former member", "Member 2", "Member 3", "Member 4"]);
  });

  test("works while paused", async () => {
    const t = newT();
    await seedFamily(t);
    await say(t, PHONES[1], "@elf stop");
    expect(await say(t, PHONES[0], "@elf forget me")).toEqual({ status: "command" });
    expect((await all(t, "members"))[0].displayName).toBe("Former member");
  });

  test("forget me in a DM forgets you in every group", async () => {
    const t = newT();
    const hash = await senderHash(HASH_SECRET, PHONES[0]);
    for (const space of ["fam-1", "fam-2"]) {
      await t.mutation(internal.messages.ingest, { photonSpaceId: space, photonMessageId: `${space}-1`, senderHash: hash, kind: "text", text: "hi", urls: [] });
    }
    expect((await signedFetch(t, wirePayload({ id: "dm-forget", phone: PHONES[0], text: "xoá tôi", dm: true }))).status).toBe(200);
    const members = await all(t, "members");
    expect(members).toHaveLength(2);
    expect(members.every((m) => m.displayName === "Former member")).toBe(true);
  });
});

describe("DM commands", () => {
  test.each([
    ["privacy", "command"],
    ["stop", "command"],
    ["hello elf", "intro"],
  ] as const)("%s → %s, replies once to the sealed DM", async (text, status) => {
    const t = newT();
    const args = { photonMessageId: "dm-1", senderHash: await senderHash(HASH_SECRET, PHONES[0]), sealedSpace: "sealed-x", text };
    expect(await t.mutation(internal.dm.ingest, args)).toEqual({ status });
    expect(await t.mutation(internal.dm.ingest, args)).toEqual({ status: "duplicate" });
    const rows = await all(t, "outbox");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "reply", target: { kind: "dm", sealed: "sealed-x" } });
  });
});

describe("quiet hours", () => {
  async function groupAt23(t: T) {
    vi.setSystemTime(new Date("2026-12-19T16:00:00Z")); // 23:00 ICT
    await say(t, PHONES[0], "hi");
    const group = await onlyGroup(t);
    await t.run(async (ctx) => await ctx.db.patch("groups", group._id, { timezone: "Asia/Ho_Chi_Minh" }));
    return { ...group, timezone: "Asia/Ho_Chi_Minh" };
  }

  test("a proactive message at 23:00 ICT waits until 08:00", async () => {
    const t = newT();
    const group = await groupAt23(t);
    const id = await t.mutation(internal.outbox.enqueueMessage, {
      groupId: group._id, target: { kind: "space", spaceId: SPACE }, text: "price drop!", kind: "proactive", dedupeKey: "price:1",
    });
    const row = (await all(t, "outbox")).find((r) => r._id === id)!;
    expect(row.sendAfter).toBe(new Date("2026-12-20T01:00:00Z").getTime());
    // Not claimable before then.
    expect(await t.mutation(internal.outbox.claim, { outboxId: id! })).toBeNull();
    vi.setSystemTime(new Date("2026-12-20T01:00:00Z"));
    expect(await t.mutation(internal.outbox.claim, { outboxId: id! })).toMatchObject({ text: "price drop!", attempts: 1 });
  });

  test("replies and the welcome go out at once, even at night", async () => {
    const t = newT();
    const group = await groupAt23(t);
    const id = await t.mutation(internal.outbox.enqueueMessage, {
      groupId: group._id, target: { kind: "space", spaceId: SPACE }, text: "added!", kind: "reply", dedupeKey: "reply:1",
    });
    const now = Date.now();
    for (const row of await all(t, "outbox")) expectNear(row.sendAfter, now);
    expect(id).not.toBeNull();
  });

  test("a group with start = end has no quiet hours", async () => {
    const t = newT();
    const group = await groupAt23(t);
    await t.run(async (ctx) => await ctx.db.patch("groups", group._id, { quietStartHour: 0, quietEndHour: 0 }));
    await t.mutation(internal.outbox.enqueueMessage, {
      groupId: group._id, target: { kind: "space", spaceId: SPACE }, text: "digest", kind: "proactive", dedupeKey: "digest:1",
    });
    const row = (await all(t, "outbox")).find((r) => r.dedupeKey === "digest:1")!;
    expectNear(row.sendAfter, Date.now());
  });
});

describe("outbox", () => {
  async function oneRow(t: T) {
    const id = await t.mutation(internal.outbox.enqueueMessage, { target: { kind: "space", spaceId: SPACE }, text: "x", kind: "reply", dedupeKey: "k1" });
    expect(await t.mutation(internal.outbox.enqueueMessage, { target: { kind: "space", spaceId: SPACE }, text: "x", kind: "reply", dedupeKey: "k1" })).toBeNull();
    return id!;
  }
  const row = async (t: T, id: Id<"outbox">) => await t.run(async (ctx) => (await ctx.db.get("outbox", id))!);

  test("claim is exclusive; success marks sent", async () => {
    const t = newT();
    const id = await oneRow(t);
    expect(await t.mutation(internal.outbox.claim, { outboxId: id })).toMatchObject({ attempts: 1 });
    expect(await t.mutation(internal.outbox.claim, { outboxId: id })).toBeNull();
    await t.mutation(internal.outbox.markResult, { outboxId: id, ok: true });
    const sent = await row(t, id);
    expect(sent.status).toBe("sent");
    expectNear(sent.sentAt, Date.now());
    // A late result for a row no longer sending changes nothing.
    await t.mutation(internal.outbox.markResult, { outboxId: id, ok: false, error: "late" });
    expect((await row(t, id)).status).toBe("sent");
  });

  test("failures back off, then fail for good after MAX_ATTEMPTS", async () => {
    const t = newT();
    const id = await oneRow(t);
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      vi.setSystemTime((await row(t, id)).sendAfter);
      expect(await t.mutation(internal.outbox.claim, { outboxId: id })).toMatchObject({ attempts: attempt });
      await t.mutation(internal.outbox.markResult, { outboxId: id, ok: false, error: `boom ${attempt}` });
      const r = await row(t, id);
      if (attempt < MAX_ATTEMPTS) {
        expect(r).toMatchObject({ status: "pending", lastError: `boom ${attempt}` });
        expectNear(r.sendAfter, Date.now() + 30_000 * 4 ** (attempt - 1));
      } else {
        expect(r).toMatchObject({ status: "failed", attempts: MAX_ATTEMPTS, lastError: `boom ${MAX_ATTEMPTS}` });
      }
    }
  });

  test("the retry cron picks up only rows 30 s overdue", async () => {
    const t = newT();
    await oneRow(t);
    expect(await t.mutation(internal.outbox.retry, {})).toBe(0);
    vi.setSystemTime(Date.now() + 31_000);
    expect(await t.mutation(internal.outbox.retry, {})).toBe(1);
  });
});

describe("POST /photon/webhook", () => {
  test("stores a signed group message", async () => {
    const t = newT();
    const res = await signedFetch(t, wirePayload({ id: "w1", phone: PHONES[0], text: "@elf add https://tiki.vn/scarf" }));
    expect(res.status).toBe(200);
    const [msg] = await all(t, "messages");
    expect(msg).toMatchObject({ kind: "text", urls: ["https://tiki.vn/scarf"], status: "queued" });
    expect((await all(t, "members"))[0].senderHash).toBe(await senderHash(HASH_SECRET, PHONES[0]));
  });

  test("keeps the attachment id and our line for a voice note", async () => {
    const t = newT();
    const res = await signedFetch(t, wirePayload({ id: "v1", phone: PHONES[0], content: { type: "voice", id: "att-9", mimeType: "audio/x-caf" } }));
    expect(res.status).toBe(200);
    expect((await all(t, "messages"))[0]).toMatchObject({ kind: "audio", attachment: { id: "att-9", mimeType: "audio/x-caf", line: "shared" } });
  });

  test("rejects a bad signature, a stale timestamp and missing headers with 401/400", async () => {
    const t = newT();
    const payload = wirePayload({ id: "w2", phone: PHONES[0], text: "hi" });
    expect((await signedFetch(t, payload, { secret: "forged" })).status).toBe(401);
    expect((await signedFetch(t, payload, { ts: Math.floor(Date.now() / 1000) - 301 })).status).toBe(401);
    const bare = await t.fetch("/photon/webhook", { method: "POST", body: JSON.stringify(payload) });
    expect(bare.status).toBeGreaterThanOrEqual(400);
    expect(bare.status).toBeLessThan(500);
    expect(await all(t, "messages")).toHaveLength(0);
  });

  test("acknowledges events it ignores, refuses bad JSON", async () => {
    const t = newT();
    expect((await signedFetch(t, wirePayload({ id: "r1", phone: PHONES[0], content: { type: "reaction", emoji: "❤️" } }))).status).toBe(200);
    expect((await signedFetch(t, "{not json")).status).toBe(400);
    expect(await all(t, "groups")).toHaveLength(0);
  });

  test("answers 500 when secrets are not configured", async () => {
    const t = newT();
    vi.stubEnv("SENDER_HASH_SECRET", "");
    expect((await signedFetch(t, wirePayload({ id: "w3", phone: PHONES[0], text: "hi" }))).status).toBe(500);
  });
});
