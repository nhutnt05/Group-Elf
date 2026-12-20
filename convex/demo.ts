// Demo helpers (docs/02 §7): internal only, for the live demo and judges.
// Run: npx convex run demo:forcePriceCheck '{"itemId":"...","fakePriceMinor":3999}'
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalMutation, type MutationCtx } from "./_generated/server";

type CheckStatus = "recorded" | "failed" | "skipped" | "inactive";

/**
 * Runs the price watcher for one wishlist item now. With `fakePriceMinor`
 * (demo groups only) it records a SIMULATED price instead of scraping: the
 * snapshot source is "simulated" and the alert says "(simulated price drop)".
 */
export const forcePriceCheck = internalAction({
  args: { itemId: v.id("wishlistItems"), fakePriceMinor: v.optional(v.number()) },
  returns: v.object({
    status: v.union(v.literal("recorded"), v.literal("failed"), v.literal("skipped"), v.literal("inactive"), v.literal("no_watch")),
    notice: v.union(v.literal("drop"), v.literal("back_in_stock"), v.null()),
  }),
  handler: async (ctx, { itemId, fakePriceMinor }): Promise<{ status: CheckStatus | "no_watch"; notice: "drop" | "back_in_stock" | null }> => {
    const watchId: Id<"priceWatches"> | null = await ctx.runQuery(internal.priceWatch.byItem, { itemId });
    if (!watchId) return { status: "no_watch" as const, notice: null };
    return await ctx.runAction(internal.priceWatchRun.checkWatch, { watchId, fakePriceMinor });
  },
});

const DEMO_TOKEN = "demo";
const DAY = 24 * 60 * 60 * 1000;

/**
 * Creates the "Carter Family 🎄" demo group behind /g/demo (docs/02 §7):
 * 5 members, 4 wishes (one with a price history), 3 expenses, 1 event.
 * Idempotent: an existing demo group is left as it is.
 * Run: npx convex run demo:seed
 */
export const seed = internalMutation({
  args: {},
  returns: v.object({ shareToken: v.string(), created: v.boolean() }),
  handler: async (ctx) => await seedDemo(ctx),
});

async function seedDemo(ctx: MutationCtx): Promise<{ shareToken: string; created: boolean }> {
  const existing = await ctx.db
    .query("groups")
    .withIndex("by_share", (q) => q.eq("shareToken", DEMO_TOKEN))
    .first();
  if (existing) return { shareToken: DEMO_TOKEN, created: false };

  const now = Date.now();
  const groupId = await ctx.db.insert("groups", {
    photonSpaceId: "demo",
    name: "Carter Family 🎄",
    currency: "USD",
    minorDigits: 2,
    shareToken: DEMO_TOKEN,
    locale: "en",
    channel: "web",
    timezone: "America/New_York",
    paused: false,
    quietStartHour: 22,
    quietEndHour: 8,
    isDemo: true,
    createdAt: now,
  });
  const names: Array<[string, string[]]> = [["Emma", []], ["Leo", []], ["Mom", ["mum", "mother"]], ["Dad", ["father"]], ["Grandma", ["granny", "nana"]]];
  const ids: Id<"members">[] = [];
  for (const [i, [displayName, aliases]] of names.entries()) {
    ids.push(
      await ctx.db.insert("members", {
        groupId,
        // Demo people have no phone behind them; grandma isn't in the chat.
        senderHash: i === 4 ? `offline:demo-${i}` : `demo:${i}`,
        displayName,
        aliases,
        isBot: false,
        joinedAt: now - (10 - i) * DAY,
      }),
    );
  }
  const [emma, leo, mom, dad, grandma] = ids;
  const wish = (forMemberId: Id<"members">, title: string, extra: Partial<Doc<"wishlistItems">> = {}) =>
    ctx.db.insert("wishlistItems", { groupId, forMemberId, addedByMemberId: emma, title, status: "open", createdAt: now - 3 * DAY, ...extra });

  const scarf = await wish(mom, "Red wool scarf", { notes: "deep red", budgetMinor: 6_000, url: "https://example.com/red-wool-scarf", priceMinor: 4_590, inStock: true });
  await wish(mom, "Air fryer", { status: "claimed", claimedByMemberId: leo, budgetMinor: 12_000 });
  await wish(dad, "“The Alchemist” book", { addedByMemberId: leo, notes: "hardcover" });
  await wish(grandma, "Neck massager", { budgetMinor: 8_000 });

  const watchId = await ctx.db.insert("priceWatches", {
    itemId: scarf,
    url: "https://example.com/red-wool-scarf",
    lastPriceMinor: 4_590,
    lowestPriceMinor: 4_590,
    lastCheckedAt: now - DAY,
    lastInStock: true,
    active: true, // the cron skips demo groups; demo.forcePriceCheck simulates drops
  });
  for (const [daysAgo, priceMinor] of [[3, 5_600], [2, 5_600], [1.5, 5_200], [1, 4_590]] as const) {
    await ctx.db.insert("priceSnapshots", { watchId, priceMinor, inStock: true, checkedAt: now - daysAgo * DAY, source: "simulated" });
  }

  const spend = (paidByMemberId: Id<"members">, amountMinor: number, description: string, daysAgo: number) =>
    ctx.db.insert("expenses", { groupId, paidByMemberId, amountMinor, description, splitAmong: [emma, leo, mom, dad], deleted: false, createdAt: now - daysAgo * DAY });
  await spend(emma, 8_900, "Christmas tree", 4);
  await spend(leo, 3_450, "String lights", 3);
  await spend(dad, 16_000, "Restaurant booking", 1);

  // Facts for "@elf ideas for Emma under $40" (suggestGifts): likes steer the
  // search, the allergy removes wool items.
  const facts: Array<[number, string]> = [
    [0, "likes music and books"],
    [0, "allergic to wool"],
    [2, "likes gardening"],
  ];
  for (const [who, fact] of facts) await ctx.db.insert("memories", { groupId, aboutMemberId: ids[who], fact, createdAt: now - 3 * DAY });
  await ctx.db.insert("events", { groupId, title: "Christmas dinner at Grandma's", startsAt: now + 4 * DAY, location: "Grandma's house", createdAt: now - DAY });

  const feed: Array<[string, string, number]> = [
    ["🎁", "Emma added “Red wool scarf” to Mom's wishlist", 3],
    ["💸", "Emma paid $89.00 for Christmas tree", 4],
    ["🤫", "A gift was claimed", 2],
    ["📉", "Red wool scarf for Mom dropped to $45.90 (was $52.00) (simulated price drop)", 1],
    ["📅", "Christmas dinner at Grandma's added", 1],
  ];
  for (const [icon, text, daysAgo] of feed) await ctx.db.insert("activity", { groupId, icon, text, createdAt: now - daysAgo * DAY });
  return { shareToken: DEMO_TOKEN, created: true };
}

/**
 * Deletes every isDemo group and everything that hangs off it, then seeds a
 * fresh one (docs/02 §7, docs/04 §1: the demo board resets every hour).
 * Real groups are never touched: each delete is reached from an isDemo group.
 * Run: npx convex run demo:reset
 */
export const reset = internalMutation({
  args: {},
  returns: v.object({ deletedGroups: v.number(), shareToken: v.string() }),
  handler: async (ctx) => {
    const groups = (await ctx.db.query("groups").collect()).filter((g) => g.isDemo);
    for (const g of groups) await deleteGroupData(ctx, g._id);
    const seeded = await seedDemo(ctx);
    return { deletedGroups: groups.length, shareToken: seeded.shareToken };
  },
});

async function deleteGroupData(ctx: MutationCtx, groupId: Id<"groups">) {
  const group = await ctx.db.get("groups", groupId);
  if (!group?.isDemo) throw new Error("refusing to delete a non-demo group");

  const items = await ctx.db.query("wishlistItems").withIndex("by_group", (q) => q.eq("groupId", groupId)).collect();
  for (const item of items) {
    for (const w of await ctx.db.query("priceWatches").withIndex("by_item", (q) => q.eq("itemId", item._id)).collect()) {
      for (const snap of await ctx.db.query("priceSnapshots").withIndex("by_watch", (q) => q.eq("watchId", w._id)).collect()) {
        await ctx.db.delete("priceSnapshots", snap._id);
      }
      await ctx.db.delete("priceWatches", w._id);
    }
    await ctx.db.delete("wishlistItems", item._id);
  }
  for (const r of await ctx.db.query("santaRounds").withIndex("by_group", (q) => q.eq("groupId", groupId)).collect()) {
    for (const a of await ctx.db.query("santaAssignments").withIndex("by_round", (q) => q.eq("roundId", r._id)).collect()) {
      await ctx.db.delete("santaAssignments", a._id);
    }
    await ctx.db.delete("santaRounds", r._id);
  }
  const messages = await ctx.db.query("messages").withIndex("by_group_time", (q) => q.eq("groupId", groupId)).collect();
  for (const m of messages) {
    for (const run of await ctx.db.query("agentRuns").withIndex("by_message", (q) => q.eq("messageId", m._id)).collect()) {
      await ctx.db.delete("agentRuns", run._id);
    }
    if (m.audioStorageId) await ctx.storage.delete(m.audioStorageId);
    await ctx.db.delete("messages", m._id);
  }
  for (const e of await ctx.db.query("expenses").withIndex("by_group", (q) => q.eq("groupId", groupId)).collect()) await ctx.db.delete("expenses", e._id);
  for (const e of await ctx.db.query("events").withIndex("by_group_time", (q) => q.eq("groupId", groupId)).collect()) await ctx.db.delete("events", e._id);
  for (const a of await ctx.db.query("activity").withIndex("by_group_time", (q) => q.eq("groupId", groupId)).collect()) await ctx.db.delete("activity", a._id);
  for (const m of await ctx.db.query("memories").withIndex("by_group_member", (q) => q.eq("groupId", groupId)).collect()) await ctx.db.delete("memories", m._id);
  for (const g of await ctx.db.query("giftIdeas").withIndex("by_group", (q) => q.eq("groupId", groupId)).collect()) await ctx.db.delete("giftIdeas", g._id);
  for (const c of await ctx.db.query("calls").withIndex("by_group", (q) => q.eq("groupId", groupId)).collect()) await ctx.db.delete("calls", c._id);
  for (const w of await ctx.db.query("wrappedCards").withIndex("by_group", (q) => q.eq("groupId", groupId)).collect()) {
    await ctx.storage.delete(w.storageId);
    await ctx.db.delete("wrappedCards", w._id);
  }
  // The web chat's history lives in the outbox; a scheduled send for a deleted row is a no-op (claim → null).
  for (const o of await ctx.db.query("outbox").withIndex("by_group_time", (q) => q.eq("groupId", groupId)).collect()) await ctx.db.delete("outbox", o._id);
  for (const m of await ctx.db.query("members").withIndex("by_group", (q) => q.eq("groupId", groupId)).collect()) await ctx.db.delete("members", m._id);
  await ctx.db.delete("groups", groupId);
}
