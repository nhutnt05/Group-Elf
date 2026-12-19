// Wishlist tools (docs/03 §1.3 addWishlistItem, claimItem). Called by the agent.
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { fail, groupMembers, logActivity, ok, toolResultValidator, toRefs } from "./activity";
import { randomToken } from "./lib/crypto";
import { displayNameFrom, normalizeName, resolveMember } from "./lib/members";
import { formatAmount, parseAmount } from "./lib/money";

const toolArgs = { groupId: v.id("groups"), speakerId: v.id("members"), sourceMessageId: v.optional(v.id("messages")) };

/**
 * Finds the member a wish is for. Someone the family talks about who isn't in
 * the chat (grandma, the kids) becomes an "offline" member: a name only, with
 * no sender behind it, so their wishlist can still live on the board.
 */
async function recipient(ctx: MutationCtx, group: Doc<"groups">, speakerId: Id<"members">, name: string) {
  const members = await groupMembers(ctx, group._id);
  const found = resolveMember(name, toRefs(members), speakerId);
  if (found.kind === "found") return { id: found.id as Id<"members">, created: false };
  if (found.kind === "ambiguous") return null;
  const id = await ctx.db.insert("members", {
    groupId: group._id,
    senderHash: `offline:${randomToken()}`,
    displayName: displayNameFrom(name),
    aliases: [name.trim()],
    isBot: false,
    joinedAt: Date.now(),
  });
  return { id, created: true };
}

export const add = internalMutation({
  args: {
    ...toolArgs,
    forMember: v.string(),
    title: v.string(),
    notes: v.optional(v.string()),
    budgetText: v.optional(v.string()),
    url: v.optional(v.string()),
  },
  returns: toolResultValidator,
  handler: async (ctx, args) => {
    const group = await ctx.db.get("groups", args.groupId);
    if (!group) return fail("Group not found.");
    const title = args.title.trim().slice(0, 120);
    if (!title) return fail("What is the gift? Ask for the item.");

    let budgetMinor: number | undefined;
    if (args.budgetText?.trim()) {
      const parsed = parseAmount(args.budgetText, group.currency, group.minorDigits);
      if (parsed === null) return fail(`Couldn't read the budget "${args.budgetText}". Ask for it again.`);
      budgetMinor = parsed;
    }

    const who = await recipient(ctx, group, args.speakerId, args.forMember);
    if (!who) return fail(`More than one member is called "${args.forMember}". Ask which one.`);
    const forMember = (await ctx.db.get("members", who.id))!;
    const speaker = await ctx.db.get("members", args.speakerId);

    const itemId = await ctx.db.insert("wishlistItems", {
      groupId: group._id,
      forMemberId: who.id,
      addedByMemberId: args.speakerId,
      title,
      notes: args.notes?.trim().slice(0, 200) || undefined,
      url: args.url?.trim() || undefined,
      budgetMinor,
      status: "open",
      sourceMessageId: args.sourceMessageId,
      createdAt: Date.now(),
    });
    if (args.url?.trim()) {
      // Price checks themselves land with Firecrawl (Day 3 / P3.2).
      await ctx.db.insert("priceWatches", { itemId, url: args.url.trim(), active: true });
    }
    await logActivity(ctx, group._id, "🎁", `${speaker?.displayName ?? "Someone"} added “${title}” to ${forMember.displayName}'s wishlist`, args.sourceMessageId);

    const budget = budgetMinor !== undefined ? `, budget ${formatAmount(budgetMinor, group.currency, group.locale)}` : "";
    return ok(`Added “${title}” for ${forMember.displayName}${budget}.${who.created ? ` (${forMember.displayName} is new on the board.)` : ""}`);
  },
});

export const claim = internalMutation({
  args: { ...toolArgs, itemTitle: v.string(), forMember: v.string() },
  returns: toolResultValidator,
  handler: async (ctx, args) => {
    const group = await ctx.db.get("groups", args.groupId);
    if (!group) return fail("Group not found.");
    const members = await groupMembers(ctx, group._id);
    const who = resolveMember(args.forMember, toRefs(members), args.speakerId);
    if (who.kind !== "found") return fail(`I don't know who "${args.forMember}" is. Ask whose wishlist.`);
    if (who.id === args.speakerId) return fail("You can't claim your own wish.");

    const items = await ctx.db
      .query("wishlistItems")
      .withIndex("by_group_for", (q) => q.eq("groupId", group._id).eq("forMemberId", who.id as Id<"members">))
      .collect();
    const key = normalizeName(args.itemTitle);
    const matches = items.filter((i) => i.status !== "removed" && normalizeName(i.title).includes(key));
    if (matches.length === 0) return fail(`No wish like "${args.itemTitle}" on that list.`);
    if (matches.length > 1) return fail(`Several wishes match "${args.itemTitle}". Ask which one.`);
    const item = matches[0];
    if (item.claimedByMemberId) {
      return fail(item.claimedByMemberId === args.speakerId ? "You already claimed it." : "Someone else already claimed it.");
    }
    await ctx.db.patch("wishlistItems", item._id, { claimedByMemberId: args.speakerId, status: "claimed" });
    // Surprise protection: the feed never says what was claimed or by whom.
    await logActivity(ctx, group._id, "🤫", "A gift was claimed");
    return ok("Claimed. Keep it secret: don't repeat the item in the reply.");
  },
});
