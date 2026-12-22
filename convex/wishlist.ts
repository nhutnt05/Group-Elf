// Wishlist tools (docs/03 §1.3 addWishlistItem, claimItem). Called by the agent.
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { fail, groupMembers, logActivity, ok, toolResultValidator, toRefs } from "./activity";
import { randomToken } from "./lib/crypto";
import { displayNameFrom, normalizeName, resolveMember } from "./lib/members";
import { formatAmount, parseAmount } from "./lib/money";
import { isHttpUrl } from "./lib/product";
import { outcomeValidator, recordCheck } from "./priceWatch";
import { internal } from "./_generated/api";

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

/** Open (or claimed) wishes of one member: where a new link may belong. */
async function liveItems(ctx: MutationCtx, groupId: Id<"groups">, forMemberId: Id<"members">) {
  const items = await ctx.db
    .query("wishlistItems")
    .withIndex("by_group_for", (q) => q.eq("groupId", groupId).eq("forMemberId", forMemberId))
    .collect();
  return items.filter((i) => i.status === "open" || i.status === "claimed");
}

/** The same wish said in other words: "scarf" ↔ "blue scarf". */
function sameWish(a: string, b: string) {
  const x = normalizeName(a);
  const y = normalizeName(b);
  return !!x && !!y && (x.includes(y) || y.includes(x));
}

export const add = internalMutation({
  args: {
    ...toolArgs,
    forMember: v.string(),
    title: v.string(),
    notes: v.optional(v.string()),
    budgetText: v.optional(v.string()),
    url: v.optional(v.string()),
    // What Firecrawl read from `url` while the message was processed (docs/03 §4).
    scrape: v.optional(outcomeValidator),
  },
  returns: toolResultValidator,
  handler: async (ctx, args) => {
    const group = await ctx.db.get("groups", args.groupId);
    if (!group) return fail("Group not found.");
    if (!args.forMember.trim()) return fail('Who is this for? Ask "Who is this for?".');
    const scraped = args.scrape?.ok ? args.scrape : undefined;
    const title = (args.title.trim() || scraped?.title || "").slice(0, 120);
    if (!title) return fail("What is the gift? Ask for the item.");
    const url = args.url?.trim();
    if (url && !isHttpUrl(url)) return fail("That link doesn't look like a web page. Ask for the product link.");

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

    // A link for a wish that is already on the list is attached to it, not added
    // twice; the same wish said again without a link is not added twice either.
    const live = who.created ? [] : await liveItems(ctx, group._id, who.id);
    const existing =
      (url && live.find((i) => i.url === url)) ||
      (url && live.find((i) => !i.url && sameWish(i.title, title))) ||
      (!url && live.find((i) => sameWish(i.title, title))) ||
      undefined;

    let itemId: Id<"wishlistItems">;
    let verb: string;
    if (existing) {
      itemId = existing._id;
      verb = !url || existing.url === url ? "Already on the list" : "Added the link to";
      await ctx.db.patch("wishlistItems", itemId, {
        ...(url ? { url } : {}),
        ...(budgetMinor !== undefined && existing.budgetMinor === undefined ? { budgetMinor } : {}),
      });
    } else {
      verb = "Added";
      itemId = await ctx.db.insert("wishlistItems", {
        groupId: group._id,
        forMemberId: who.id,
        addedByMemberId: args.speakerId,
        title,
        notes: args.notes?.trim().slice(0, 200) || undefined,
        url,
        budgetMinor,
        status: "open",
        sourceMessageId: args.sourceMessageId,
        createdAt: Date.now(),
      });
      await logActivity(ctx, group._id, "🎁", `${speaker?.displayName ?? "Someone"} added “${title}” to ${forMember.displayName}'s wishlist`, args.sourceMessageId);
    }

    let priceNote = "";
    if (url) {
      const watch = await ctx.db
        .query("priceWatches")
        .withIndex("by_item", (q) => q.eq("itemId", itemId))
        .first();
      const watchId =
        watch && watch.url === url
          ? watch._id
          : await ctx.db.insert("priceWatches", { itemId, url, active: true });
      if (watch && watch._id !== watchId) await ctx.db.patch("priceWatches", watch._id, { active: false });

      const price = scraped?.priceMinor;
      const priced = price !== undefined;
      if (args.scrape && (watchId !== watch?._id || priced)) {
        await recordCheck(ctx, watchId, args.scrape, { firecrawlHit: priced, firecrawlMiss: !priced && (args.scrape.ok || args.scrape.configured) });
      }
      if (priced) {
        priceNote = `, now ${formatAmount(price, group.currency, group.locale)}${scraped?.inStock === false ? " (out of stock)" : ""}`;
      } else {
        // No price from Firecrawl: Anchor Browser tries in the background (docs/03 §9a).
        await ctx.scheduler.runAfter(0, internal.priceWatchRun.checkWatch, { watchId, skipFirecrawl: !!args.scrape });
      }
      priceNote += ". Watching the price";
    }

    const budget = budgetMinor !== undefined ? `, budget ${formatAmount(budgetMinor, group.currency, group.locale)}` : "";
    const newMember = who.created ? ` (${forMember.displayName} is new on the board.)` : "";
    const where = verb === "Added" ? `“${title}” for ${forMember.displayName}` : `${forMember.displayName}'s “${existing!.title}”`;
    return ok(`${verb} ${where}${budget}${priceNote}.${newMember}`);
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

/**
 * "What's on Mom's wishlist?" (tool getWishlist). The reply is read in the
 * group, where the person themself may be: claims are never mentioned, only
 * what is wished, the budget and the last checked price (docs/03 §1.4).
 */
export const forAgent = internalQuery({
  args: { groupId: v.id("groups"), speakerId: v.id("members"), forMember: v.string() },
  returns: toolResultValidator,
  handler: async (ctx, args) => {
    const group = await ctx.db.get("groups", args.groupId);
    if (!group) return fail("Group not found.");
    const members = await groupMembers(ctx, group._id);
    const who = resolveMember(args.forMember, toRefs(members), args.speakerId);
    if (who.kind !== "found") return fail(`I don't know who "${args.forMember}" is. Ask whose wishlist.`);
    const name = members.find((m) => m._id === who.id)?.displayName ?? "them";
    const items = (
      await ctx.db
        .query("wishlistItems")
        .withIndex("by_group_for", (q) => q.eq("groupId", group._id).eq("forMemberId", who.id as Id<"members">))
        .collect()
    ).filter((i) => i.status !== "removed");
    if (items.length === 0) return ok(`${name}'s wishlist is empty.`);
    const money = (m: number) => formatAmount(m, group.currency, group.locale);
    const lines = items.slice(0, 10).map((i) => {
      const extra = [
        i.notes,
        i.budgetMinor !== undefined ? `budget ${money(i.budgetMinor)}` : undefined,
        i.priceMinor !== undefined ? `last checked price ${money(i.priceMinor)}` : undefined,
      ].filter(Boolean);
      return `${i.title}${extra.length ? ` (${extra.join(", ")})` : ""}`;
    });
    const more = items.length > 10 ? ` …and ${items.length - 10} more on the board.` : "";
    return ok(
      `${name}'s wishlist: ${lines.join("; ")}.${more} Never say whether anything is claimed or bought: the board shows that to everyone except ${name}.`,
    );
  },
});
