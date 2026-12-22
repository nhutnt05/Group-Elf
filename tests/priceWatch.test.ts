// P3.2 — price watcher. Scrapers are mocked: no Firecrawl/Anchor calls here.
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import type { ScrapeResult } from "../convex/lib/product";
import schema from "../convex/schema";
import { modules } from "./test.setup";

// The mocked scrapers. Each test sets what the "store page" says.
const scrapers = vi.hoisted(() => ({
  firecrawl: vi.fn<(...a: unknown[]) => Promise<ScrapeResult>>(),
  anchor: vi.fn<(...a: unknown[]) => Promise<ScrapeResult>>(),
}));
vi.mock("../convex/adapters/firecrawl", () => ({ scrapeProduct: scrapers.firecrawl }));
vi.mock("../convex/adapters/anchor", () => ({ scrapeProductWithBrowser: scrapers.anchor }));

const newT = () => convexTest(schema, modules);
type T = ReturnType<typeof newT>;
const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-19T05:00:00Z")); // Sat 12:00 ICT, outside quiet hours
  scrapers.firecrawl.mockReset();
  scrapers.anchor.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

const fmt = (m: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "VND" }).format(m);

/** A group with Linh and Mom, one wish for Mom with a watched link. */
async function setup(t: T, opts: { isDemo?: boolean; paused?: boolean; status?: "open" | "bought" } = {}) {
  return await t.run(async (ctx) => {
    const groupId = await ctx.db.insert("groups", {
      photonSpaceId: "chat-guid",
      name: "Nguyen",
      currency: "VND",
      minorDigits: 0,
      shareToken: "x".repeat(24),
      locale: "en",
      channel: "imessage",
      timezone: "Asia/Ho_Chi_Minh",
      paused: opts.paused ?? false,
      quietStartHour: 22,
      quietEndHour: 8,
      isDemo: opts.isDemo ?? false,
      createdAt: Date.now(),
    });
    const member = (name: string) =>
      ctx.db.insert("members", { groupId, senderHash: `h-${name}`, displayName: name, aliases: [], isBot: false, joinedAt: Date.now() });
    const linh = await member("Linh");
    const mom = await member("Mom");
    const itemId = await ctx.db.insert("wishlistItems", {
      groupId,
      forMemberId: mom,
      addedByMemberId: linh,
      title: "Red scarf",
      url: "https://shop.test/scarf",
      status: opts.status ?? "open",
      createdAt: Date.now(),
    });
    const watchId = await ctx.db.insert("priceWatches", { itemId, url: "https://shop.test/scarf", active: true });
    return { groupId, linh, mom, itemId, watchId };
  });
}

const ok = (priceMinor?: number, inStock?: boolean, source: "firecrawl" | "anchor" | "simulated" = "firecrawl") => ({
  ok: true as const,
  source,
  ...(priceMinor !== undefined ? { priceMinor } : {}),
  ...(inStock !== undefined ? { inStock } : {}),
});
const failed = (configured = true) => ({ ok: false as const, reason: "timeout", configured });

const record = (t: T, watchId: Id<"priceWatches">, check: ReturnType<typeof ok> | ReturnType<typeof failed>, flags = {}) =>
  t.mutation(internal.priceWatch.record, { watchId, check, ...flags });
const all = async <N extends "priceWatches" | "priceSnapshots" | "outbox" | "wishlistItems" | "activity">(t: T, table: N) =>
  await t.run(async (ctx) => await ctx.db.query(table).collect());
const watch = async (t: T, id: Id<"priceWatches">) => await t.run(async (ctx) => (await ctx.db.get("priceWatches", id))!);

describe("priceWatch.record (watcher logic)", () => {
  test("first price: snapshot + item price, no alert", async () => {
    const t = newT();
    const s = await setup(t);
    const r = await record(t, s.watchId, { ...ok(1_000_000, true), imageUrl: "https://cdn.test/a.jpg" } as ReturnType<typeof ok>);
    expect(r).toEqual({ status: "recorded", notice: null });
    const [snap] = await all(t, "priceSnapshots");
    expect(snap).toMatchObject({ watchId: s.watchId, priceMinor: 1_000_000, inStock: true, source: "firecrawl" });
    expect((await all(t, "wishlistItems"))[0]).toMatchObject({ priceMinor: 1_000_000, inStock: true, imageUrl: "https://cdn.test/a.jpg" });
    expect(await watch(t, s.watchId)).toMatchObject({ lastPriceMinor: 1_000_000, lowestPriceMinor: 1_000_000, lastInStock: true, failures: 0 });
    expect(await all(t, "outbox")).toHaveLength(0);
  });

  test("a ≥5% drop sends one 📉 proactive message; the same price never alerts twice", async () => {
    const t = newT();
    const s = await setup(t);
    await record(t, s.watchId, ok(1_000_000, true));
    expect(await record(t, s.watchId, ok(900_000, true))).toEqual({ status: "recorded", notice: "drop" });

    const [msg] = await all(t, "outbox");
    expect(msg).toMatchObject({ kind: "proactive", target: { kind: "space", spaceId: "chat-guid" } });
    expect(msg.text).toBe(`📉 Red scarf for Mom dropped to ${fmt(900_000)} (was ${fmt(1_000_000)})`);
    expect(await watch(t, s.watchId)).toMatchObject({ lastNotifiedPriceMinor: 900_000, lowestPriceMinor: 900_000 });
    expect((await all(t, "activity")).some((a) => a.icon === "📉")).toBe(true);

    // Back up, then down to the same price again: no repeat alert.
    await record(t, s.watchId, ok(1_000_000, true));
    expect((await record(t, s.watchId, ok(900_000, true))).notice).toBeNull();
    // A new low does alert.
    expect((await record(t, s.watchId, ok(800_000, true))).notice).toBe("drop");
    expect(await all(t, "outbox")).toHaveLength(2);
    expect(await all(t, "priceSnapshots")).toHaveLength(5);
  });

  test("small drops (<5%) are not news", async () => {
    const t = newT();
    const s = await setup(t);
    await record(t, s.watchId, ok(1_000_000, true));
    expect((await record(t, s.watchId, ok(960_000, true))).notice).toBeNull();
    expect(await all(t, "outbox")).toHaveLength(0);
  });

  test("back in stock → 📦", async () => {
    const t = newT();
    const s = await setup(t);
    await record(t, s.watchId, ok(1_000_000, false));
    expect((await record(t, s.watchId, ok(1_000_000, true))).notice).toBe("back_in_stock");
    expect((await all(t, "outbox"))[0].text).toBe("📦 Red scarf for Mom is back in stock!");
  });

  test("Vietnamese group gets the alert in Vietnamese", async () => {
    const t = newT();
    const s = await setup(t);
    await t.run(async (ctx) => await ctx.db.patch("groups", s.groupId, { locale: "vi" }));
    await record(t, s.watchId, ok(1_000_000, true));
    await record(t, s.watchId, ok(500_000, true));
    expect((await all(t, "outbox"))[0].text).toMatch(/^📉 Red scarf cho Mom giảm còn .+ \(trước .+\)$/u);
  });

  test("simulated prices are labelled", async () => {
    const t = newT();
    const s = await setup(t);
    await record(t, s.watchId, ok(1_000_000, true));
    await record(t, s.watchId, ok(700_000, true, "simulated"));
    expect((await all(t, "outbox"))[0].text).toContain("(simulated price drop)");
    expect((await all(t, "priceSnapshots"))[1].source).toBe("simulated");
    expect((await all(t, "activity")).find((a) => a.icon === "📉")?.text).toContain("simulated");
  });

  test("paused group: state is kept, nothing is sent", async () => {
    const t = newT();
    const s = await setup(t, { paused: true });
    await record(t, s.watchId, ok(1_000_000, true));
    expect((await record(t, s.watchId, ok(500_000, true))).notice).toBe("drop");
    expect(await all(t, "outbox")).toHaveLength(0);
  });

  test("3 failed checks in a row stop the watch; a missing key doesn't count", async () => {
    const t = newT();
    const s = await setup(t);
    await record(t, s.watchId, failed(false));
    expect((await watch(t, s.watchId)).failures).toBe(0);
    await record(t, s.watchId, failed());
    await record(t, s.watchId, ok()); // page read, but no price or stock: also a failure
    expect(await watch(t, s.watchId)).toMatchObject({ failures: 2, active: true });
    await record(t, s.watchId, failed());
    expect(await watch(t, s.watchId)).toMatchObject({ failures: 3, active: false });
    expect(await all(t, "priceSnapshots")).toHaveLength(0);
    expect(await record(t, s.watchId, ok(1, true))).toEqual({ status: "inactive", notice: null });
  });

  test("a success resets the failure count", async () => {
    const t = newT();
    const s = await setup(t);
    await record(t, s.watchId, failed());
    await record(t, s.watchId, failed());
    await record(t, s.watchId, ok(1_000_000));
    expect((await watch(t, s.watchId)).failures).toBe(0);
  });

  test("2 Firecrawl misses → needsBrowser; a Firecrawl hit resets the count", async () => {
    const t = newT();
    const s = await setup(t);
    await record(t, s.watchId, ok(1_000_000, true, "anchor"), { firecrawlMiss: true });
    expect(await watch(t, s.watchId)).toMatchObject({ firecrawlMisses: 1 });
    expect((await watch(t, s.watchId)).needsBrowser).toBeUndefined();
    await record(t, s.watchId, ok(1_000_000, true, "anchor"), { firecrawlMiss: true });
    expect(await watch(t, s.watchId)).toMatchObject({ firecrawlMisses: 2, needsBrowser: true });
    await record(t, s.watchId, ok(1_000_000, true), { firecrawlHit: true });
    expect((await watch(t, s.watchId)).firecrawlMisses).toBe(0);
  });

  test("a bought item is no longer watched", async () => {
    const t = newT();
    const s = await setup(t, { status: "bought" });
    expect(await record(t, s.watchId, ok(1_000_000, true))).toEqual({ status: "inactive", notice: null });
    expect((await watch(t, s.watchId)).active).toBe(false);
  });
});

describe("priceWatch.due", () => {
  test("active watches not checked for ~6 h, oldest first", async () => {
    const t = newT();
    const s = await setup(t);
    const ids = await t.run(async (ctx) => {
      const mk = (lastCheckedAt: number | undefined, active = true) =>
        ctx.db.insert("priceWatches", { itemId: s.itemId, url: "https://shop.test/x", active, lastCheckedAt });
      return {
        old: await mk(Date.now() - 7 * HOUR),
        fresh: await mk(Date.now() - HOUR),
        off: await mk(undefined, false),
      };
    });
    expect(await t.query(internal.priceWatch.due, { now: Date.now() })).toEqual([s.watchId, ids.old]);
  });
});

describe("priceWatchRun.checkWatch (mocked Firecrawl + Anchor)", () => {
  test("Firecrawl price → recorded, Anchor not used", async () => {
    const t = newT();
    const s = await setup(t);
    scrapers.firecrawl.mockResolvedValue({ ok: true, source: "firecrawl", product: { priceMinor: 1_000_000, inStock: true } });
    expect(await t.action(internal.priceWatchRun.checkWatch, { watchId: s.watchId })).toEqual({ status: "recorded", notice: null });
    expect(scrapers.firecrawl).toHaveBeenCalledWith("https://shop.test/scarf", "VND", 0);
    expect(scrapers.anchor).not.toHaveBeenCalled();
    expect((await all(t, "priceSnapshots"))[0].source).toBe("firecrawl");
  });

  test("no price from Firecrawl → Anchor fallback, snapshot.source = anchor", async () => {
    const t = newT();
    const s = await setup(t);
    scrapers.firecrawl.mockResolvedValue({ ok: true, source: "firecrawl", product: { title: "Red scarf" } });
    scrapers.anchor.mockResolvedValue({ ok: true, source: "anchor", product: { priceMinor: 990_000, inStock: true } });
    await t.action(internal.priceWatchRun.checkWatch, { watchId: s.watchId });
    expect((await all(t, "priceSnapshots"))[0]).toMatchObject({ source: "anchor", priceMinor: 990_000 });
    expect((await watch(t, s.watchId)).firecrawlMisses).toBe(1);
  });

  test("runAll checks due watches and alerts on a drop", async () => {
    const t = newT();
    const s = await setup(t);
    await record(t, s.watchId, ok(1_000_000, true));
    vi.setSystemTime(Date.now() + 6 * HOUR);
    scrapers.firecrawl.mockResolvedValue({ ok: true, source: "firecrawl", product: { priceMinor: 800_000, inStock: true } });
    expect(await t.action(internal.priceWatchRun.runAll, {})).toEqual({ checked: 1, alerts: 1 });
    expect(await all(t, "outbox")).toHaveLength(1);
  });

  test("fake prices only in demo groups (simulated)", async () => {
    const t = newT();
    const real = await setup(t);
    await expect(t.action(internal.priceWatchRun.checkWatch, { watchId: real.watchId, fakePriceMinor: 1 })).rejects.toThrow(/demo/);

    const t2 = newT();
    const demo = await setup(t2, { isDemo: true });
    await record(t2, demo.watchId, ok(1_000_000, true));
    expect(await t2.action(internal.demo.forcePriceCheck, { itemId: demo.itemId, fakePriceMinor: 790_000 })).toEqual({ status: "recorded", notice: "drop" });
    expect(scrapers.firecrawl).not.toHaveBeenCalled();
    const [msg] = await all(t2, "outbox");
    expect(msg.text).toContain("(simulated price drop)");
    await expect(t2.action(internal.demo.forcePriceCheck, { itemId: demo.itemId, fakePriceMinor: 1.5 })).rejects.toThrow(/integer/);
  });

  test("forcePriceCheck on an item without a link", async () => {
    const t = newT();
    const s = await setup(t);
    const itemId = await t.run(async (ctx) =>
      await ctx.db.insert("wishlistItems", { groupId: s.groupId, forMemberId: s.mom, addedByMemberId: s.linh, title: "Book", status: "open", createdAt: Date.now() }),
    );
    expect(await t.action(internal.demo.forcePriceCheck, { itemId })).toEqual({ status: "no_watch", notice: null });
  });
});

describe("a link in a message → wishlist.add with the scrape", () => {
  const add = (t: T, s: Awaited<ReturnType<typeof setup>>, extra: Record<string, unknown>) =>
    t.mutation(internal.wishlist.add, { groupId: s.groupId, speakerId: s.linh, forMember: "Mom", title: "", ...extra });

  test("priced link: new wish named from the page, first snapshot, price in the reply", async () => {
    const t = newT();
    const s = await setup(t);
    const res = await add(t, s, {
      url: "https://shop.test/lego",
      scrape: { ok: true, source: "firecrawl", title: "Lego Castle", priceMinor: 2_000_000, inStock: true },
    });
    expect(res.ok).toBe(true);
    expect(res.message).toBe(`Added “Lego Castle” for Mom, now ${fmt(2_000_000)}. Watching the price.`);
    const items = await all(t, "wishlistItems");
    expect(items.find((i) => i.title === "Lego Castle")).toMatchObject({ priceMinor: 2_000_000, url: "https://shop.test/lego" });
    expect(await all(t, "priceSnapshots")).toHaveLength(1);
  });

  test("link for a wish already on the list is attached to it", async () => {
    const t = newT();
    const s = await setup(t);
    await t.run(async (ctx) =>
      await ctx.db.insert("wishlistItems", { groupId: s.groupId, forMemberId: s.mom, addedByMemberId: s.linh, title: "Book", status: "open", createdAt: Date.now() }),
    );
    const res = await add(t, s, { title: "book", url: "https://shop.test/book", scrape: { ok: true, source: "firecrawl", priceMinor: 100_000 } });
    expect(res.message).toContain("Added the link to Mom's “Book”");
    const items = await all(t, "wishlistItems");
    expect(items).toHaveLength(2);
    expect(items.find((i) => i.title === "Book")?.url).toBe("https://shop.test/book");
  });

  test("the same link twice is not a second wish", async () => {
    const t = newT();
    const s = await setup(t);
    const res = await add(t, s, { title: "scarf", url: "https://shop.test/scarf" });
    expect(res.message).toContain("Already on the list");
    expect(await all(t, "wishlistItems")).toHaveLength(1);
    expect(await all(t, "priceWatches")).toHaveLength(1);
  });

  test("no price from Firecrawl → Anchor check scheduled", async () => {
    const t = newT();
    const s = await setup(t);
    await add(t, s, { title: "Lamp", url: "https://shop.test/lamp", scrape: { ok: true, source: "firecrawl", title: "Lamp" } });
    const jobs = await t.run(async (ctx) => await ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.some((j) => j.name.includes("priceWatchRun") && (j.args[0] as { skipFirecrawl?: boolean }).skipFirecrawl === true)).toBe(true);
  });

  test("no recipient → ask “Who is this for?”", async () => {
    const t = newT();
    const s = await setup(t);
    const res = await add(t, s, { forMember: " ", title: "Lamp", url: "https://shop.test/lamp" });
    expect(res).toMatchObject({ ok: false });
    expect(res.message).toContain("Who is this for?");
  });

  test("non-web links are refused", async () => {
    const t = newT();
    const s = await setup(t);
    expect((await add(t, s, { title: "Lamp", url: "javascript:alert(1)" })).ok).toBe(false);
  });
});

test("priceWatch.due skips demo groups", async () => {
  const t = newT();
  const s = await setup(t, { isDemo: true });
  expect(await t.query(internal.priceWatch.due, { now: Date.now() })).toEqual([]);
  void s;
});
