// P4.4 — suggestGifts database side: facts from memories, the code-written
// list, and "@elf add 2" putting the scraped idea on the wishlist.
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";

const newT = () => convexTest(schema, modules);
type T = ReturnType<typeof newT>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-20T05:00:00Z"));
  vi.stubEnv("PUBLIC_APP_URL", "https://groupelf.test");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

async function demo(t: T) {
  await t.mutation(internal.demo.seed, {});
  return await t.run(async (ctx) => {
    const group = (await ctx.db.query("groups").first())!;
    const members = await ctx.db.query("members").collect();
    const id = (name: string) => members.find((m) => m.displayName === name)!._id;
    return { groupId: group._id, linh: id("Linh"), minh: id("Minh"), me: id("Mẹ") };
  });
}

const IDEAS = [
  { title: "Tai nghe Bluetooth", url: "https://shop.test/tai-nghe", priceMinor: 450_000, source: "firecrawl" as const },
  { title: "Sách Nhà giả kim", url: "https://shop.test/sach", priceMinor: 89_000, source: "anchor" as const, imageUrl: "https://shop.test/sach.jpg" },
  { title: "Sổ tay da", url: "https://shop.test/so-tay", priceMinor: 199_000, source: "firecrawl" as const },
];

describe("gifts", () => {
  test("context: member, budget by lib/money, facts from memories", async () => {
    const t = newT();
    const s = await demo(t);
    const r = await t.query(internal.gifts.context, { groupId: s.groupId, speakerId: s.minh, forMember: "linh", budgetText: "500k" });
    expect(r).toMatchObject({ ok: true, forName: "Linh", budgetMinor: 500_000, currency: "VND", locale: "vi" });
    if (!r.ok) throw new Error();
    expect(r.avoid).toEqual(expect.arrayContaining(["len", "wool"]));
    expect(r.likes).toEqual(expect.arrayContaining(["music", "books"]));

    expect(await t.query(internal.gifts.context, { groupId: s.groupId, speakerId: s.minh, forMember: "Zorro" })).toMatchObject({ ok: false });
    expect(await t.query(internal.gifts.context, { groupId: s.groupId, speakerId: s.minh, forMember: "Linh", budgetText: "lots" })).toMatchObject({
      ok: false,
    });
  });

  test("save sends the numbered list written by code, and logs no prices", async () => {
    const t = newT();
    const s = await demo(t);
    const r = await t.mutation(internal.gifts.save, { groupId: s.groupId, forMemberId: s.linh, budgetMinor: 500_000, ideas: IDEAS });
    expect(r.ok).toBe(true);
    const out = await t.run(async (ctx) => await ctx.db.query("outbox").collect());
    expect(out).toHaveLength(1);
    expect(out[0].text).toContain("1. Tai nghe Bluetooth — 450.000");
    expect(out[0].text).toContain("2. Sách Nhà giả kim — 89.000");
    const feed = await t.run(async (ctx) => await ctx.db.query("activity").order("desc").first());
    expect(feed!.text).toBe("3 gift ideas found for Linh");
  });

  test("pick: idea n of the latest list, for a day; then it goes on the wishlist with its scraped price", async () => {
    const t = newT();
    const s = await demo(t);
    await t.mutation(internal.gifts.save, { groupId: s.groupId, forMemberId: s.linh, budgetMinor: 500_000, ideas: IDEAS });
    const now = Date.now();
    expect(await t.query(internal.gifts.pick, { groupId: s.groupId, n: 4, now })).toMatchObject({ ok: false });
    expect(await t.query(internal.gifts.pick, { groupId: s.groupId, n: 2, now: now + 25 * 60 * 60 * 1000 })).toMatchObject({ ok: false });
    const picked = await t.query(internal.gifts.pick, { groupId: s.groupId, n: 2, now });
    expect(picked).toMatchObject({ ok: true, forName: "Linh", idea: { title: "Sách Nhà giả kim", priceMinor: 89_000 } });
    if (!picked.ok) throw new Error();

    // What the addSuggestedGift executor does with it.
    const { idea } = picked;
    const added = await t.mutation(internal.wishlist.add, {
      groupId: s.groupId,
      speakerId: s.minh,
      forMember: picked.forName,
      title: idea.title,
      url: idea.url,
      scrape: { ok: true, source: idea.source, title: idea.title, priceMinor: idea.priceMinor, imageUrl: idea.imageUrl },
    });
    expect(added.ok).toBe(true);
    const item = await t.run(async (ctx) =>
      (await ctx.db.query("wishlistItems").collect()).find((i) => i.title === "Sách Nhà giả kim"),
    );
    expect(item).toMatchObject({ forMemberId: s.linh, priceMinor: 89_000, url: "https://shop.test/sach" });
  });

  test("forget me removes ideas made for that person", async () => {
    const t = newT();
    const s = await demo(t);
    await t.mutation(internal.gifts.save, { groupId: s.groupId, forMemberId: s.linh, ideas: IDEAS });
    await t.mutation(internal.gifts.save, { groupId: s.groupId, forMemberId: s.me as Id<"members">, ideas: IDEAS });
    await t.run(async (ctx) => {
      const { forgetMember } = await import("./members");
      await forgetMember(ctx, s.linh);
    });
    const left = await t.run(async (ctx) => await ctx.db.query("giftIdeas").collect());
    expect(left.map((g) => g.forMemberId)).toEqual([s.me]);
  });
});
