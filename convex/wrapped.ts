// "Family Wrapped" card (docs/03 §9c, wrapItUp tool). Code counts the season;
// Treg draws a text-free festive picture; the board lays the REAL numbers over
// it as HTML, so a model never writes (or misspells) a number.
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalMutation, type QueryCtx } from "./_generated/server";
import { fail, logActivity, ok, toolResultValidator } from "./activity";
import { settlement } from "./expenses";
import { groupBoardLink } from "./groups";
import { enqueue } from "./outbox";
import { rateLimiter } from "./rateLimits";

export type WrappedStats = { giftsClaimed: number; giftsBought: number; settledTransfers: number; events: number };

/** The numbers on the card, all counted here. */
export async function wrappedStats(ctx: QueryCtx, group: Doc<"groups">): Promise<WrappedStats> {
  const items = await ctx.db
    .query("wishlistItems")
    .withIndex("by_group", (q) => q.eq("groupId", group._id))
    .collect();
  const events = await ctx.db
    .query("events")
    .withIndex("by_group_time", (q) => q.eq("groupId", group._id))
    .collect();
  const { transfers } = await settlement(ctx, group);
  return {
    giftsClaimed: items.filter((i) => i.status === "claimed" || i.status === "bought").length,
    giftsBought: items.filter((i) => i.status === "bought").length,
    // How few payments settle every shared cost (settleUp minimises them).
    settledTransfers: transfers.length,
    events: events.length,
  };
}

/** wrapItUp tool: checks the cap, then makes the card in the background. */
export const request = internalMutation({
  args: { groupId: v.id("groups"), speakerId: v.id("members"), sourceMessageId: v.optional(v.id("messages")) },
  returns: toolResultValidator,
  handler: async (ctx, { groupId, sourceMessageId }) => {
    const group = await ctx.db.get("groups", groupId);
    if (!group) return fail("Group not found.");
    if (!env.TREG_TOKEN) return fail("Family Wrapped cards aren't switched on yet. Say so briefly.");
    // docs/03 §9c: 3 cards per group per day; the public demo 20 per hour.
    const limit = await rateLimiter.limit(ctx, group.isDemo ? "wrappedDemo" : "wrappedCard", { key: groupId });
    if (!limit.ok) return fail("This group already made its Family Wrapped cards for today. Try again tomorrow.");
    await ctx.scheduler.runAfter(0, internal.wrappedRun.generate, {
      groupId,
      requestKey: sourceMessageId ?? `${groupId}:${Date.now()}`,
    });
    return ok("Making the Family Wrapped card now. It appears on the board in about a minute, and I'll post when it's ready.");
  },
});

/** Stores a finished card with the numbers counted now, and tells the chat. */
export const save = internalMutation({
  args: { groupId: v.id("groups"), storageId: v.id("_storage"), model: v.string(), requestKey: v.string() },
  returns: v.union(v.id("wrappedCards"), v.null()),
  handler: async (ctx, { groupId, storageId, model, requestKey }): Promise<Id<"wrappedCards"> | null> => {
    const group = await ctx.db.get("groups", groupId);
    if (!group) {
      await ctx.storage.delete(storageId); // group deleted (demo reset) meanwhile
      return null;
    }
    const cardId = await ctx.db.insert("wrappedCards", {
      groupId,
      storageId,
      model,
      stats: await wrappedStats(ctx, group),
      createdAt: Date.now(),
    });
    await logActivity(ctx, groupId, "🎁", "A Family Wrapped card was made");
    if (!group.paused) {
      await enqueue(ctx, {
        group,
        target: { kind: "space", spaceId: group.photonSpaceId },
        text: `${group.locale === "vi" ? "🎁 Thiệp Family Wrapped xong rồi!" : "🎁 Your Family Wrapped card is ready!"} ${groupBoardLink(group)}`,
        kind: "reply",
        dedupeKey: `wrapped:${requestKey}`,
      });
    }
    return cardId;
  },
});

/** The image didn't come back: one short note in the chat. */
export const failed = internalMutation({
  args: { groupId: v.id("groups"), requestKey: v.string() },
  returns: v.null(),
  handler: async (ctx, { groupId, requestKey }) => {
    const group = await ctx.db.get("groups", groupId);
    if (!group || group.paused) return null;
    await enqueue(ctx, {
      group,
      target: { kind: "space", spaceId: group.photonSpaceId },
      text: group.locale === "vi" ? "🎨 Lần này mình chưa vẽ được thiệp, thử lại sau nhé." : "🎨 Couldn't make the card this time, try again later.",
      kind: "reply",
      dedupeKey: `wrapped:${requestKey}`,
    });
    return null;
  },
});
