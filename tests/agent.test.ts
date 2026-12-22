// P2.2 — tool mutations and the agent's begin/finish (no model call here;
// model behaviour is scored by `npm run eval`).
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "./test.setup";
import { senderHash } from "../convex/lib/crypto";

const SECRET = "test-sender-hash-secret";
const SPACE = "chat-guid-family";
const newT = () => convexTest(schema, modules);
type T = ReturnType<typeof newT>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-19T05:00:00Z")); // Sat 12:00 ICT
  vi.stubEnv("SENDER_HASH_SECRET", SECRET);
  vi.stubEnv("PUBLIC_APP_URL", "https://groupelf.test");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

let seq = 0;
async function say(t: T, phone: string, text: string) {
  await t.mutation(internal.messages.ingest, {
    photonSpaceId: SPACE,
    photonMessageId: `a${++seq}`,
    senderHash: await senderHash(SECRET, phone),
    kind: "text",
    text,
    urls: [],
  });
}

/** Vietnamese group with Linh (speaker), Minh, Mom; returns ids by name. */
async function family(t: T) {
  await say(t, "+84900000001", "hi");
  await say(t, "+84900000002", "hi");
  await say(t, "+84900000003", "hi");
  return await t.run(async (ctx) => {
    const group = (await ctx.db.query("groups").first())!;
    // These cases exercise a Vietnamese family (VND, "1tr2", ICT); new groups default to en/USD.
    await ctx.db.patch("groups", group._id, { currency: "VND", minorDigits: 0, locale: "vi", timezone: "Asia/Ho_Chi_Minh" });
    const members = await ctx.db.query("members").collect();
    const names = ["Linh", "Minh", "Mom"];
    for (const [i, m] of members.entries()) await ctx.db.patch("members", m._id, { displayName: names[i], aliases: i === 2 ? ["mẹ"] : [] });
    const [linh, minh, mom] = members.map((m) => m._id);
    return { groupId: group._id, linh, minh, mom };
  });
}

const rows = async <N extends "wishlistItems" | "expenses" | "events" | "activity" | "priceWatches" | "members" | "outbox" | "agentRuns">(t: T, table: N) =>
  await t.run(async (ctx) => await ctx.db.query(table).collect());

describe("addWishlistItem → wishlist.add", () => {
  test("adds for an alias, parses the budget, starts a price watch, logs activity", async () => {
    const t = newT();
    const f = await family(t);
    const res = await t.mutation(internal.wishlist.add, {
      groupId: f.groupId, speakerId: f.linh, forMember: "Mẹ", title: "khăn len đỏ", notes: "size M", budgetText: "500k", url: "https://tiki.vn/x",
    });
    expect(res.ok).toBe(true);
    expect(res.message).toContain("500.000");
    const [item] = await rows(t, "wishlistItems");
    expect(item).toMatchObject({ forMemberId: f.mom, addedByMemberId: f.linh, budgetMinor: 500_000, status: "open", title: "khăn len đỏ" });
    expect(await rows(t, "priceWatches")).toHaveLength(1);
    expect((await rows(t, "activity")).some((a) => a.icon === "🎁" && a.text.includes("Mom"))).toBe(true);
  });

  test("the same wish again without a link is not added twice; the first keeps its link", async () => {
    const t = newT();
    const f = await family(t);
    await t.mutation(internal.wishlist.add, { groupId: f.groupId, speakerId: f.linh, forMember: "Mom", title: "Red wool scarf", url: "https://tiki.vn/scarf" });
    const again = await t.mutation(internal.wishlist.add, { groupId: f.groupId, speakerId: f.minh, forMember: "mẹ", title: "red wool scarf", budgetText: "600k" });
    expect(again).toMatchObject({ ok: true });
    expect(again.message).toContain("Already on the list");
    const items = await rows(t, "wishlistItems");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ url: "https://tiki.vn/scarf", budgetMinor: 600_000 });
  });

  test("“me” is the speaker", async () => {
    const t = newT();
    const f = await family(t);
    await t.mutation(internal.wishlist.add, { groupId: f.groupId, speakerId: f.minh, forMember: "me", title: "AirPods" });
    expect((await rows(t, "wishlistItems"))[0].forMemberId).toBe(f.minh);
  });

  test("someone not in the chat becomes an offline member, not counted in splits", async () => {
    const t = newT();
    const f = await family(t);
    const res = await t.mutation(internal.wishlist.add, { groupId: f.groupId, speakerId: f.linh, forMember: "grandma", title: "tea set" });
    expect(res.message).toContain("Grandma");
    const grandma = (await rows(t, "members")).find((m) => m.displayName === "Grandma")!;
    expect(grandma.senderHash).toMatch(/^offline:/);
    // A second wish for her reuses the same member.
    await t.mutation(internal.wishlist.add, { groupId: f.groupId, speakerId: f.minh, forMember: "Grandma", title: "scarf" });
    expect((await rows(t, "members")).filter((m) => m.displayName === "Grandma")).toHaveLength(1);
    // “Split among everyone” = the 3 people in the chat.
    await t.mutation(internal.expenses.add, { groupId: f.groupId, speakerId: f.linh, amountText: "300k", description: "dinner" });
    expect((await rows(t, "expenses"))[0].splitAmong).toHaveLength(3);
    // A new chat member is still "Member 4", not 5.
    await say(t, "+84900000004", "hi");
    expect((await rows(t, "members")).at(-1)!.displayName).toBe("Member 4");
  });

  test("an unreadable budget or empty title is a question, nothing stored", async () => {
    const t = newT();
    const f = await family(t);
    expect((await t.mutation(internal.wishlist.add, { groupId: f.groupId, speakerId: f.linh, forMember: "Mom", title: "x", budgetText: "a lot" })).ok).toBe(false);
    expect((await t.mutation(internal.wishlist.add, { groupId: f.groupId, speakerId: f.linh, forMember: "Mom", title: "  " })).ok).toBe(false);
    expect(await rows(t, "wishlistItems")).toHaveLength(0);
  });
});

describe("claimItem → wishlist.claim", () => {
  test("claims by partial title; the feed doesn't say what or by whom", async () => {
    const t = newT();
    const f = await family(t);
    await t.mutation(internal.wishlist.add, { groupId: f.groupId, speakerId: f.mom, forMember: "me", title: "Blue wool scarf" });
    const res = await t.mutation(internal.wishlist.claim, { groupId: f.groupId, speakerId: f.linh, itemTitle: "blue scarf".split(" ")[0], forMember: "Mom" });
    expect(res.ok).toBe(true);
    expect((await rows(t, "wishlistItems"))[0]).toMatchObject({ claimedByMemberId: f.linh, status: "claimed" });
    const feed = (await rows(t, "activity")).find((a) => a.icon === "🤫")!;
    expect(feed.text).toBe("A gift was claimed");
    // Already claimed.
    expect((await t.mutation(internal.wishlist.claim, { groupId: f.groupId, speakerId: f.minh, itemTitle: "scarf", forMember: "Mom" })).message).toContain("Someone else");
    expect((await t.mutation(internal.wishlist.claim, { groupId: f.groupId, speakerId: f.linh, itemTitle: "scarf", forMember: "Mom" })).message).toContain("already");
  });

  test("unknown person, own wish, no match, several matches", async () => {
    const t = newT();
    const f = await family(t);
    await t.mutation(internal.wishlist.add, { groupId: f.groupId, speakerId: f.mom, forMember: "me", title: "red scarf" });
    await t.mutation(internal.wishlist.add, { groupId: f.groupId, speakerId: f.mom, forMember: "me", title: "blue scarf" });
    const claim = (speakerId: Id<"members">, itemTitle: string, forMember: string) =>
      t.mutation(internal.wishlist.claim, { groupId: f.groupId, speakerId, itemTitle, forMember });
    expect((await claim(f.linh, "scarf", "Santa")).ok).toBe(false);
    expect((await claim(f.mom, "red", "me")).ok).toBe(false);
    expect((await claim(f.linh, "bike", "Mom")).ok).toBe(false);
    expect((await claim(f.linh, "scarf", "Mom")).message).toContain("Several");
  });
});

describe("getWishlist → wishlist.forAgent", () => {
  test("lists wishes with budget and price; never says what is claimed; removed items stay hidden", async () => {
    const t = newT();
    const f = await family(t);
    await t.mutation(internal.wishlist.add, { groupId: f.groupId, speakerId: f.linh, forMember: "mẹ", title: "khăn len đỏ", budgetText: "500k" });
    await t.mutation(internal.wishlist.add, { groupId: f.groupId, speakerId: f.linh, forMember: "Mom", title: "nồi chiên" });
    await t.mutation(internal.wishlist.add, { groupId: f.groupId, speakerId: f.linh, forMember: "Mom", title: "old idea" });
    await t.mutation(internal.wishlist.claim, { groupId: f.groupId, speakerId: f.minh, itemTitle: "nồi chiên", forMember: "Mom" });
    await t.run(async (ctx) => {
      const old = (await ctx.db.query("wishlistItems").collect()).find((i) => i.title === "old idea")!;
      await ctx.db.patch("wishlistItems", old._id, { status: "removed" });
    });

    const r = await t.query(internal.wishlist.forAgent, { groupId: f.groupId, speakerId: f.mom, forMember: "me" });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("Mom's wishlist: khăn len đỏ (budget 500.000");
    expect(r.message).toContain("nồi chiên");
    expect(r.message).not.toContain("old idea");
    expect(r.message).not.toMatch(/Minh|claimed by|bought by|nồi chiên \(claimed/i);
    expect(r.message).toContain("Never say whether anything is claimed");

    expect((await t.query(internal.wishlist.forAgent, { groupId: f.groupId, speakerId: f.linh, forMember: "Minh" })).message).toBe("Minh's wishlist is empty.");
    expect((await t.query(internal.wishlist.forAgent, { groupId: f.groupId, speakerId: f.linh, forMember: "Santa" })).ok).toBe(false);
  });
});

describe("addExpense / getBalances / undoLastExpense", () => {
  test("parses 1tr2, splits among everyone in the chat, settles exactly", async () => {
    const t = newT();
    const f = await family(t);
    const res = await t.mutation(internal.expenses.add, { groupId: f.groupId, speakerId: f.linh, amountText: "1tr2", description: "gà tây" });
    expect(res).toMatchObject({ ok: true });
    expect(res.message).toContain("1.200.000");
    expect(res.message).toContain("split 3 ways (everyone in the chat: Linh, Minh, Mom)");
    expect(res.message).not.toContain("not in the chat");
    expect((await rows(t, "expenses"))[0]).toMatchObject({ amountMinor: 1_200_000, paidByMemberId: f.linh, deleted: false });

    const bal = await t.query(internal.expenses.balancesForAgent, { groupId: f.groupId });
    expect(bal.ok).toBe(true);
    expect(bal.message).toContain("Minh → Linh");
    expect(bal.message).toContain("Mom → Linh");
    expect(bal.message).toContain("400.000");
  });

  test("someone on the board but not in the chat is named, not split with", async () => {
    const t = newT();
    const f = await family(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("members", { groupId: f.groupId, senderHash: "offline:grandma", displayName: "Grandma", aliases: [], isBot: false, joinedAt: Date.now() });
    });
    const res = await t.mutation(internal.expenses.add, { groupId: f.groupId, speakerId: f.linh, amountText: "300k", description: "hoa" });
    expect(res.message).toContain("split 3 ways (everyone in the chat: Linh, Minh, Mom)");
    expect(res.message).toContain("Grandma is on the board but not in the chat, so not included");
    expect((await rows(t, "expenses"))[0].splitAmong).toHaveLength(3);
    const two = await t.mutation(internal.expenses.add, { groupId: f.groupId, speakerId: f.linh, amountText: "100k", description: "taxi", splitAmong: ["Minh", "me"] });
    expect(two.message).toContain("split 2 ways (Minh, Linh)");
    expect(two.message).not.toContain("Grandma");
  });

  test("paidBy and splitAmong by name; bad amounts and unknown names are questions", async () => {
    const t = newT();
    const f = await family(t);
    await t.mutation(internal.expenses.add, {
      groupId: f.groupId, speakerId: f.linh, amountText: "2 triệu", description: "khách sạn", paidBy: "Minh", splitAmong: ["Minh", "tao", "Minh"],
    });
    expect((await rows(t, "expenses"))[0]).toMatchObject({ paidByMemberId: f.minh, splitAmong: [f.minh, f.linh] });
    const add = (o: Partial<{ amountText: string; paidBy: string; splitAmong: string[] }>) =>
      t.mutation(internal.expenses.add, { groupId: f.groupId, speakerId: f.linh, amountText: "100k", description: "x", ...o });
    expect((await add({ amountText: "a lot" })).ok).toBe(false);
    expect((await add({ amountText: "$45" })).ok).toBe(false); // wrong currency for a VND group
    expect((await add({ paidBy: "Santa" })).ok).toBe(false);
    expect((await add({ splitAmong: ["Santa"] })).ok).toBe(false);
    expect(await rows(t, "expenses")).toHaveLength(1);
  });

  test("undo removes only the speaker's latest expense", async () => {
    const t = newT();
    const f = await family(t);
    const add = (speakerId: Id<"members">, amountText: string) =>
      t.mutation(internal.expenses.add, { groupId: f.groupId, speakerId, amountText, description: "x" });
    await add(f.linh, "100k");
    await add(f.linh, "200k");
    await add(f.minh, "300k");
    const res = await t.mutation(internal.expenses.undoLast, { groupId: f.groupId, speakerId: f.linh });
    expect(res.message).toContain("200.000");
    const live = (await rows(t, "expenses")).filter((e) => !e.deleted).map((e) => e.amountMinor);
    expect(live).toEqual([100_000, 300_000]);
    expect((await t.mutation(internal.expenses.undoLast, { groupId: f.groupId, speakerId: f.mom })).ok).toBe(false);
  });

  test("balances with no expenses, and when everyone is even", async () => {
    const t = newT();
    const f = await family(t);
    expect((await t.query(internal.expenses.balancesForAgent, { groupId: f.groupId })).message).toBe("No expenses yet.");
    await t.mutation(internal.expenses.add, { groupId: f.groupId, speakerId: f.linh, amountText: "100k", description: "x", splitAmong: ["me"] });
    expect((await t.query(internal.expenses.balancesForAgent, { groupId: f.groupId })).message).toBe("Everyone is even.");
  });

  test("a forgotten payer still counts in balances", async () => {
    const t = newT();
    const f = await family(t);
    await t.mutation(internal.expenses.add, { groupId: f.groupId, speakerId: f.mom, amountText: "300k", description: "cake" });
    await t.mutation(internal.members.forget, { memberId: f.mom });
    const bal = await t.query(internal.expenses.balancesForAgent, { groupId: f.groupId });
    expect(bal.message).toContain("→ Former member: 100.000");
  });
});

describe("addEvent → events.add", () => {
  test("English whenText in the group timezone", async () => {
    const t = newT();
    const f = await family(t);
    const res = await t.mutation(internal.events.add, { groupId: f.groupId, speakerId: f.linh, title: "Christmas dinner", whenText: "Dec 24 7pm", location: "grandma's" });
    expect(res.ok).toBe(true);
    expect((await rows(t, "events"))[0]).toMatchObject({ title: "Christmas dinner", startsAt: new Date("2026-12-24T12:00:00Z").getTime(), location: "grandma's" });
    expect((await rows(t, "activity")).some((a) => a.icon === "📅")).toBe(true);
  });

  test("ambiguous or past dates are questions", async () => {
    const t = newT();
    const f = await family(t);
    expect((await t.mutation(internal.events.add, { groupId: f.groupId, speakerId: f.linh, title: "x", whenText: "at 7pm" })).message).toContain("which day");
    expect((await t.mutation(internal.events.add, { groupId: f.groupId, speakerId: f.linh, title: "x", whenText: "today 8am" })).message).toContain("past");
    expect(await rows(t, "events")).toHaveLength(0);
  });
});

describe("agent begin / finish", () => {
  test("begin builds the context once; finish queues one reply", async () => {
    const t = newT();
    const f = await family(t);
    await say(t, "+84900000001", "@elf I paid 100k for flowers");
    const msg = (await t.run(async (ctx) => await ctx.db.query("messages").order("desc").first()))!;

    const c = await t.mutation(internal.agent.data.begin, { messageId: msg._id });
    expect(c).toMatchObject({ speaker: "Linh", text: "@elf I paid 100k for flowers", group: { currency: "VND", locale: "vi" } });
    expect(c!.typingSpaceId).toBe(SPACE); // iMessage group: "typing…" goes to this chat
    expect(c!.members.map((m) => m.displayName)).toEqual(["Linh", "Minh", "Mom"]);
    expect(c!.recent.map((r) => r.speaker)).toEqual(["Linh", "Minh", "Mom"]);
    expect(await t.mutation(internal.agent.data.begin, { messageId: msg._id })).toBeNull(); // already processing

    await t.mutation(internal.agent.data.finish, { messageId: msg._id, status: "done", reply: "Saved 100.000 ₫" });
    await t.mutation(internal.agent.data.finish, { messageId: msg._id, status: "done", reply: "Saved 100.000 ₫" });
    const replies = (await rows(t, "outbox")).filter((r) => r.kind === "reply");
    expect(replies).toHaveLength(1);
    expect(replies[0]).toMatchObject({ text: "Saved 100.000 ₫", target: { kind: "space", spaceId: SPACE } });
    expect(f.groupId).toBeDefined();
  });

  test("a paused group: begin ignores the message; a late reply is dropped", async () => {
    const t = newT();
    const f = await family(t);
    await say(t, "+84900000001", "@elf hello");
    const msg = (await t.run(async (ctx) => await ctx.db.query("messages").order("desc").first()))!;
    await t.mutation(internal.groups.pause, { groupId: f.groupId });
    expect(await t.mutation(internal.agent.data.begin, { messageId: msg._id })).toBeNull();
    expect((await t.run(async (ctx) => await ctx.db.get("messages", msg._id)))!.status).toBe("ignored");
    await t.mutation(internal.agent.data.finish, { messageId: msg._id, status: "done", reply: "late" });
    expect((await rows(t, "outbox")).some((r) => r.text === "late")).toBe(false);
  });

  test("agentRuns.insert stores the audit row", async () => {
    const t = newT();
    await family(t);
    const msg = (await t.run(async (ctx) => await ctx.db.query("messages").first()))!;
    await t.mutation(internal.agentRuns.insert, {
      messageId: msg._id, input: "ctx", toolCalls: [{ name: "addExpense", args: "{}", ok: true }], reply: "ok", model: "x/y", latencyMs: 12,
    });
    expect((await rows(t, "agentRuns"))[0]).toMatchObject({ model: "x/y", latencyMs: 12 });
  });
});

describe("voice notes (P3.1)", () => {
  async function voiceNote(t: T) {
    await t.mutation(internal.messages.ingest, {
      photonSpaceId: SPACE,
      photonMessageId: `voice${++seq}`,
      senderHash: await senderHash(SECRET, "+84900000001"),
      kind: "audio",
      urls: [],
      attachment: { id: "att-1", mimeType: "audio/x-caf", line: "shared" },
    });
    return (await t.run(async (ctx) => await ctx.db.query("messages").order("desc").first()))!;
  }

  test("begin hands the attachment to the action; saveVoice stores audio and transcript", async () => {
    const t = newT();
    await family(t);
    const msg = await voiceNote(t);
    const c = await t.mutation(internal.agent.data.begin, { messageId: msg._id });
    expect(c).toMatchObject({ kind: "audio", text: "", attachment: { id: "att-1", mimeType: "audio/x-caf", line: "shared" } });

    const storageId = await t.run(async (ctx) => await ctx.storage.store(new Blob(["caf"], { type: "audio/x-caf" })));
    await t.mutation(internal.agent.data.saveVoice, { messageId: msg._id, audioStorageId: storageId });
    await t.mutation(internal.agent.data.saveVoice, { messageId: msg._id, transcript: "Tao trả 1tr2 tiền gà tây" });
    expect(await t.run(async (ctx) => await ctx.db.get("messages", msg._id))).toMatchObject({
      audioStorageId: storageId,
      transcript: "Tao trả 1tr2 tiền gà tây",
    });
  });

  test("saveVoice for a message that no longer exists deletes the audio", async () => {
    const t = newT();
    await family(t);
    const msg = await voiceNote(t);
    const storageId = await t.run(async (ctx) => {
      const id = await ctx.storage.store(new Blob(["caf"]));
      await ctx.db.delete("messages", msg._id);
      return id;
    });
    await t.mutation(internal.agent.data.saveVoice, { messageId: msg._id, audioStorageId: storageId });
    expect(await t.run(async (ctx) => await ctx.storage.get(storageId))).toBeNull();
  });

  test("items created from a voice note show 🎙️ in the feed; typed ones don't", async () => {
    const t = newT();
    const f = await family(t);
    const msg = await voiceNote(t);
    await t.mutation(internal.expenses.add, { groupId: f.groupId, speakerId: f.linh, sourceMessageId: msg._id, amountText: "1tr2", description: "gà tây" });
    await t.mutation(internal.wishlist.add, { groupId: f.groupId, speakerId: f.linh, sourceMessageId: msg._id, forMember: "Mom", title: "khăn" });
    await t.mutation(internal.events.add, { groupId: f.groupId, speakerId: f.linh, sourceMessageId: msg._id, title: "Noel", whenText: "Dec 24 7pm" });
    await t.mutation(internal.expenses.add, { groupId: f.groupId, speakerId: f.linh, amountText: "100k", description: "typed" });
    const feed = await rows(t, "activity");
    for (const icon of ["💸", "🎁", "📅"]) {
      const line = feed.find((a) => a.icon === icon && !a.text.includes("typed"))!;
      expect(line.text.startsWith("🎙️ ")).toBe(true);
    }
    expect(feed.find((a) => a.text.includes("typed"))!.text.startsWith("🎙️")).toBe(false);
  });

  test("forget me deletes the stored voice note audio and transcript", async () => {
    const t = newT();
    const f = await family(t);
    const msg = await voiceNote(t);
    const storageId = await t.run(async (ctx) => await ctx.storage.store(new Blob(["caf"])));
    await t.mutation(internal.agent.data.saveVoice, { messageId: msg._id, audioStorageId: storageId, transcript: "secret words" });
    await t.mutation(internal.members.forget, { memberId: f.linh });
    expect(await t.run(async (ctx) => await ctx.storage.get(storageId))).toBeNull();
    const after = (await t.run(async (ctx) => await ctx.db.get("messages", msg._id)))!;
    expect(after.transcript).toBeUndefined();
    expect(after.audioStorageId).toBeUndefined();
  });
});
