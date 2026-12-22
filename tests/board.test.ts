// P4.1 — public board queries: privacy contract and surprise protection.
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./test.setup";

const newT = () => convexTest(schema, modules);
type T = ReturnType<typeof newT>;
const TOKEN = "share-token-abcdefghijklmnop";
const PHONE_HASH = "hash-of-+84900000001";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-19T05:00:00Z"));
});
afterEach(() => vi.useRealTimers());

async function seed(t: T) {
  return await t.run(async (ctx) => {
    const groupId = await ctx.db.insert("groups", {
      photonSpaceId: "chat-guid-secret",
      name: "Nguyen Family",
      currency: "VND",
      minorDigits: 0,
      shareToken: TOKEN,
      locale: "vi",
      channel: "imessage",
      timezone: "Asia/Ho_Chi_Minh",
      paused: false,
      quietStartHour: 22,
      quietEndHour: 8,
      isDemo: false,
      createdAt: Date.now(),
    });
    const m = (name: string, senderHash: string, isBot = false) =>
      ctx.db.insert("members", { groupId, senderHash, displayName: name, aliases: [], isBot, joinedAt: Date.now() });
    const linh = await m("Linh", PHONE_HASH);
    const mom = await m("Mom", "hash-mom");
    const minh = await m("Minh", "hash-minh");
    await m("GroupElf", "hash-bot", true);
    const gone = await m("Former member", "forgotten:x");
    const voiceMsg = await ctx.db.insert("messages", {
      groupId, memberId: linh, photonMessageId: "p1", kind: "audio", urls: [], isDm: false, status: "done", createdAt: Date.now(),
    });
    const scarf = await ctx.db.insert("wishlistItems", {
      groupId, forMemberId: mom, addedByMemberId: linh, title: "Red scarf", url: "https://shop.test/scarf", priceMinor: 800_000,
      status: "claimed", claimedByMemberId: minh, sourceMessageId: voiceMsg, createdAt: Date.now(),
    });
    const book = await ctx.db.insert("wishlistItems", {
      groupId, forMemberId: mom, addedByMemberId: linh, title: "Book", status: "open", createdAt: Date.now(),
    });
    await ctx.db.insert("wishlistItems", {
      groupId, forMemberId: mom, addedByMemberId: linh, title: "Gone", status: "removed", createdAt: Date.now(),
    });
    const watchId = await ctx.db.insert("priceWatches", { itemId: scarf, url: "https://shop.test/scarf", active: true });
    await ctx.db.insert("priceSnapshots", { watchId, priceMinor: 1_000_000, checkedAt: Date.now() - 1000, source: "firecrawl" });
    await ctx.db.insert("priceSnapshots", { watchId, priceMinor: 800_000, checkedAt: Date.now(), source: "simulated" });
    await ctx.db.insert("expenses", {
      groupId, paidByMemberId: linh, amountMinor: 300_000, description: "Flowers", splitAmong: [linh, mom, minh], deleted: false, createdAt: Date.now(),
    });
    await ctx.db.insert("expenses", {
      groupId, paidByMemberId: minh, amountMinor: 999, description: "Undone", splitAmong: [linh, minh], deleted: true, createdAt: Date.now(),
    });
    await ctx.db.insert("events", { groupId, title: "Dinner", startsAt: Date.now() + 86_400_000, createdAt: Date.now() });
    await ctx.db.insert("events", { groupId, title: "Last week", startsAt: Date.now() - 7 * 86_400_000, createdAt: Date.now() });
    await ctx.db.insert("activity", { groupId, icon: "🎁", text: "Linh added a wish", createdAt: Date.now() - 1 });
    await ctx.db.insert("activity", { groupId, icon: "🤫", text: "A gift was claimed", createdAt: Date.now() });
    const roundId = await ctx.db.insert("santaRounds", { groupId, status: "drawn", budgetMinor: 500_000, participantIds: [linh, mom], createdAt: Date.now() });
    await ctx.db.insert("santaAssignments", { roundId, giverId: linh, receiverId: mom, revealToken: "reveal-token-linh-0001" });
    return { groupId, linh, mom, minh, gone, scarf, book };
  });
}

/** Everything a stranger with the link can read. */
async function everything(t: T, viewer?: string) {
  return JSON.stringify([
    await t.query(api.board.getGroup, { shareToken: TOKEN }),
    await t.query(api.board.wishlists, { shareToken: TOKEN, viewerMemberId: viewer }),
    await t.query(api.board.balances, { shareToken: TOKEN }),
    await t.query(api.board.events, { shareToken: TOKEN }),
    await t.query(api.board.activity, { shareToken: TOKEN }),
  ]);
}

describe("privacy contract", () => {
  test("no sender hashes, space ids, bots or Santa assignments in any response", async () => {
    const t = newT();
    const s = await seed(t);
    for (const viewer of [undefined, s.linh, s.mom]) {
      const all = await everything(t, viewer);
      expect(all).not.toContain("hash");
      expect(all).not.toContain("forgotten:");
      expect(all).not.toContain("chat-guid");
      expect(all).not.toContain("GroupElf");
      expect(all).not.toContain("reveal-token");
      expect(all).not.toContain("giver");
    }
  });

  test("a wrong share token reads nothing", async () => {
    const t = newT();
    const s = await seed(t);
    const shareToken = "wrong-token-abcdefghijklmn";
    expect(await t.query(api.board.getGroup, { shareToken })).toBeNull();
    expect(await t.query(api.board.wishlists, { shareToken })).toBeNull();
    expect(await t.query(api.board.balances, { shareToken })).toBeNull();
    expect(await t.query(api.board.events, { shareToken })).toBeNull();
    expect(await t.query(api.board.activity, { shareToken })).toBeNull();
    expect(await t.query(api.board.priceHistory, { shareToken, itemId: s.scarf })).toEqual([]);
    expect(await t.query(api.board.getGroup, { shareToken: "x".repeat(101) })).toBeNull();
  });

  test("getGroup: display names only, no bots or forgotten members", async () => {
    const t = newT();
    await seed(t);
    const g = await t.query(api.board.getGroup, { shareToken: TOKEN });
    expect(g).toMatchObject({ name: "Nguyen Family", currency: "VND", locale: "vi", timezone: "Asia/Ho_Chi_Minh", isDemo: false });
    expect(g!.members.map((m) => m.displayName)).toEqual(["Linh", "Mom", "Minh"]);
  });
});

describe("board.wishlists — surprise protection", () => {
  const scarfFor = async (t: T, viewer?: string) => {
    const cols = (await t.query(api.board.wishlists, { shareToken: TOKEN, viewerMemberId: viewer }))!;
    return cols.find((c) => c.member.displayName === "Mom")!.items.find((i) => i.title === "Red scarf")!;
  };

  test("the recipient sees her claimed wish as open, without the claimer", async () => {
    const t = newT();
    const s = await seed(t);
    const item = await scarfFor(t, s.mom);
    expect(item.status).toBe("open");
    expect(item.claimedByName).toBeUndefined();
    expect(item.claimedByMe).toBe(false);
  });

  test("a viewer who hasn't picked a name sees it as open too", async () => {
    const t = newT();
    await seed(t);
    expect((await scarfFor(t)).status).toBe("open");
    expect((await scarfFor(t, "not-an-id")).status).toBe("open");
  });

  test("another member sees who claimed it; the claimer sees it as theirs", async () => {
    const t = newT();
    const s = await seed(t);
    expect(await scarfFor(t, s.linh)).toMatchObject({ status: "claimed", claimedByName: "Minh", claimedByMe: false });
    expect(await scarfFor(t, s.minh)).toMatchObject({ status: "claimed", claimedByMe: true });
  });

  test("columns, removed items, price chip and badges", async () => {
    const t = newT();
    const s = await seed(t);
    const cols = (await t.query(api.board.wishlists, { shareToken: TOKEN, viewerMemberId: s.linh }))!;
    expect(cols.map((c) => c.member.displayName)).toEqual(["Linh", "Mom", "Minh"]);
    const mom = cols[1].items;
    expect(mom.map((i) => i.title)).toEqual(["Red scarf", "Book"]);
    expect(mom[0]).toMatchObject({ dropPercent: 20, simulated: true, watched: true, source: "voice" });
    expect(mom[1]).toMatchObject({ simulated: false, watched: false, source: "text" });
    expect(mom[1].dropPercent).toBeUndefined();
  });

  test("a forgotten member's id is not accepted as a viewer", async () => {
    const t = newT();
    const s = await seed(t);
    expect((await scarfFor(t, s.gone)).status).toBe("open");
  });
});

test("priceHistory: oldest first, with source", async () => {
  const t = newT();
  const s = await seed(t);
  const h = await t.query(api.board.priceHistory, { shareToken: TOKEN, itemId: s.scarf });
  expect(h.map((p) => [p.priceMinor, p.source])).toEqual([[1_000_000, "firecrawl"], [800_000, "simulated"]]);
  expect(await t.query(api.board.priceHistory, { shareToken: TOKEN, itemId: s.book })).toEqual([]);
});

test("balances: deleted expenses left out, nets and transfers by name", async () => {
  const t = newT();
  await seed(t);
  const b = (await t.query(api.board.balances, { shareToken: TOKEN }))!;
  expect(b.totalMinor).toBe(300_000);
  expect(b.expenses.map((e) => e.description)).toEqual(["Flowers"]);
  expect(b.expenses[0]).toMatchObject({ paidBy: "Linh", splitCount: 3 });
  expect(b.nets).toEqual([
    { name: "Linh", netMinor: 200_000 },
    { name: "Mom", netMinor: -100_000 },
    { name: "Minh", netMinor: -100_000 },
  ]);
  expect(b.transfers).toHaveLength(2);
  expect(b.transfers.every((x) => x.to === "Linh" && x.amountMinor === 100_000)).toBe(true);
});

test("events: upcoming only; activity: newest first, capped", async () => {
  const t = newT();
  await seed(t);
  expect((await t.query(api.board.events, { shareToken: TOKEN, from: Date.now() - 7_200_000 }))!.map((e) => e.title)).toEqual(["Dinner"]);
  expect(await t.query(api.board.events, { shareToken: TOKEN })).toHaveLength(2);
  const a = (await t.query(api.board.activity, { shareToken: TOKEN, limit: 1 }))!;
  expect(a.map((x) => x.text)).toEqual(["A gift was claimed"]);
  expect(await t.query(api.board.activity, { shareToken: TOKEN, limit: 1000 })).toHaveLength(2);
});

describe("board.claimFromBoard", () => {
  test("claims for the picked member; feed stays discreet", async () => {
    const t = newT();
    const s = await seed(t);
    const r = await t.mutation(api.board.claimFromBoard, { shareToken: TOKEN, memberId: s.linh, itemId: s.book });
    expect(r.ok).toBe(true);
    const book = await t.run(async (ctx) => await ctx.db.get("wishlistItems", s.book));
    expect(book).toMatchObject({ status: "claimed", claimedByMemberId: s.linh });
    const feed = (await t.query(api.board.activity, { shareToken: TOKEN }))!;
    expect(feed[0].text).toBe("A gift was claimed");
    expect(JSON.stringify(feed)).not.toContain("Book");
  });

  test("refuses: own wish, already claimed, unknown member, wrong group, bad ids", async () => {
    const t = newT();
    const s = await seed(t);
    const claim = (memberId: string, itemId: string, shareToken = TOKEN) =>
      t.mutation(api.board.claimFromBoard, { shareToken, memberId, itemId });
    expect((await claim(s.mom, s.book)).message).toBe("That's your own wish.");
    expect((await claim(s.linh, s.scarf)).message).toBe("Someone else is getting it.");
    expect((await claim(s.minh, s.scarf)).message).toBe("You already claimed it.");
    expect((await claim("nobody", s.book)).ok).toBe(false);
    expect((await claim(s.gone, s.book)).ok).toBe(false);
    expect((await claim(s.linh, "nope")).ok).toBe(false);
    expect((await claim(s.linh, s.book, "wrong-token-abcdefghijk")).ok).toBe(false);
  });
});

describe("santa.reveal", () => {
  test("receiver name + budget only", async () => {
    const t = newT();
    await seed(t);
    const r = await t.query(api.santa.reveal, { revealToken: "reveal-token-linh-0001" });
    expect(r).toEqual({
      receiver: "Mom",
      budget: new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(500_000),
      groupName: "Nguyen Family",
    });
    expect(JSON.stringify(r)).not.toContain("Linh");
  });

  test("wrong token or cancelled round → null", async () => {
    const t = newT();
    const s = await seed(t);
    expect(await t.query(api.santa.reveal, { revealToken: "reveal-token-nobody-01" })).toBeNull();
    expect(await t.query(api.santa.reveal, { revealToken: "short" })).toBeNull();
    await t.run(async (ctx) => {
      const round = (await ctx.db.query("santaRounds").first())!;
      await ctx.db.patch("santaRounds", round._id, { status: "cancelled" });
      void s;
    });
    expect(await t.query(api.santa.reveal, { revealToken: "reveal-token-linh-0001" })).toBeNull();
  });
});

test("demo.seed builds /g/demo once, with no phone-like data", async () => {
  const t = newT();
  expect(await t.mutation(internal.demo.seed, {})).toEqual({ shareToken: "demo", created: true });
  expect(await t.mutation(internal.demo.seed, {})).toEqual({ shareToken: "demo", created: false });
  const g = (await t.query(api.board.getGroup, { shareToken: "demo" }))!;
  expect(g).toMatchObject({ isDemo: true, name: "Carter Family 🎄", currency: "USD", locale: "en" });
  expect(g.members).toHaveLength(5);
  const cols = (await t.query(api.board.wishlists, { shareToken: "demo" }))!;
  expect(cols.flatMap((c) => c.items)).toHaveLength(4);
  expect(cols.flatMap((c) => c.items).find((i) => i.watched)).toMatchObject({ dropPercent: 18, simulated: true });
  expect((await t.query(api.board.balances, { shareToken: "demo" }))!.expenses).toHaveLength(3);
});

test("demo.reset rebuilds the demo board and never touches real groups", async () => {
  const t = newT();
  const real = await seed(t);
  await t.mutation(internal.demo.seed, {});
  await t.mutation(api.board.claimFromBoard, {
    shareToken: "demo",
    memberId: (await t.query(api.board.getGroup, { shareToken: "demo" }))!.members[0].id,
    itemId: (await t.query(api.board.wishlists, { shareToken: "demo" }))![2].items[0].id,
  });
  expect(await t.mutation(internal.demo.reset, {})).toEqual({ deletedGroups: 1, shareToken: "demo" });
  // Fresh demo: the claim is gone, 5 seeded feed lines.
  expect(await t.query(api.board.activity, { shareToken: "demo" })).toHaveLength(5);
  // The real group is untouched.
  expect((await t.query(api.board.getGroup, { shareToken: TOKEN }))?.members).toHaveLength(3);
  const realItems = await t.run(async (ctx) => await ctx.db.query("wishlistItems").withIndex("by_group", (q) => q.eq("groupId", real.groupId)).collect());
  expect(realItems).toHaveLength(3);
  const groups = await t.run(async (ctx) => await ctx.db.query("groups").collect());
  expect(groups.filter((g) => g.isDemo)).toHaveLength(1);
});
