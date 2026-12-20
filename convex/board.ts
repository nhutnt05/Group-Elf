// Public, read-only board queries (docs/02 §3) and the one board mutation
// ("I'll get this"). Anyone with the share link can call these, so the
// `returns` validators are the privacy contract: display names only — never
// senderHash, never a phone number or DM space, never a Santa assignment.
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { groupMembers, logActivity } from "./activity";
import { settlement } from "./expenses";
import { DROP_PERCENT } from "./lib/priceRule";

const MAX_MEMBERS = 200;
const MAX_ITEMS = 500;
const MAX_EXPENSES = 100;
const MAX_ACTIVITY = 50;
const MAX_SNAPSHOTS = 30;

const locale = v.union(v.literal("en"), v.literal("vi"));
const snapshotSource = v.union(v.literal("firecrawl"), v.literal("anchor"), v.literal("simulated"));

async function groupByToken(ctx: QueryCtx, shareToken: string): Promise<Doc<"groups"> | null> {
  if (!shareToken || shareToken.length > 100) return null;
  return await ctx.db
    .query("groups")
    .withIndex("by_share", (q) => q.eq("shareToken", shareToken))
    .first();
}

/** A member of this group (not a bot, not forgotten), or null. Ids from the URL are untrusted. */
async function memberOf(ctx: QueryCtx, group: Doc<"groups">, id: string | undefined) {
  if (!id) return null;
  const memberId = ctx.db.normalizeId("members", id);
  if (!memberId) return null;
  const m = await ctx.db.get("members", memberId);
  return m && m.groupId === group._id && !m.isBot && !m.senderHash.startsWith("forgotten:") ? m : null;
}

export const getGroup = query({
  args: { shareToken: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      name: v.string(),
      currency: v.string(),
      locale,
      timezone: v.string(),
      paused: v.boolean(),
      isDemo: v.boolean(),
      members: v.array(v.object({ id: v.id("members"), displayName: v.string() })),
    }),
  ),
  handler: async (ctx, { shareToken }) => {
    const group = await groupByToken(ctx, shareToken);
    if (!group) return null;
    const members = await ctx.db
      .query("members")
      .withIndex("by_group", (q) => q.eq("groupId", group._id))
      .take(MAX_MEMBERS);
    return {
      name: group.name,
      currency: group.currency,
      locale: group.locale,
      timezone: group.timezone,
      paused: group.paused,
      isDemo: group.isDemo,
      members: members
        .filter((m) => !m.isBot && !m.senderHash.startsWith("forgotten:"))
        .map((m) => ({ id: m._id, displayName: m.displayName })),
    };
  },
});

const itemValidator = v.object({
  id: v.id("wishlistItems"),
  title: v.string(),
  notes: v.optional(v.string()),
  url: v.optional(v.string()),
  imageUrl: v.optional(v.string()),
  budgetMinor: v.optional(v.number()),
  priceMinor: v.optional(v.number()),
  inStock: v.optional(v.boolean()),
  status: v.union(v.literal("open"), v.literal("claimed"), v.literal("bought")),
  claimedByMe: v.boolean(),
  claimedByName: v.optional(v.string()),
  dropPercent: v.optional(v.number()), // "📉 −18%" vs the highest checked price
  simulated: v.boolean(), // latest price came from demo.forcePriceCheck: the UI labels it
  watched: v.boolean(),
  source: v.union(v.literal("voice"), v.literal("link"), v.literal("text")),
});
type Item = typeof itemValidator.type;

/**
 * Wishlists grouped by recipient. Surprise protection: claims are shown only
 * to a viewer who picked "I am…" and is not the recipient. Everyone else —
 * the recipient, or anyone who hasn't picked — sees every wish as open.
 */
export const wishlists = query({
  args: { shareToken: v.string(), viewerMemberId: v.optional(v.string()) },
  returns: v.union(
    v.null(),
    v.array(v.object({ member: v.object({ id: v.id("members"), displayName: v.string() }), items: v.array(itemValidator) })),
  ),
  handler: async (ctx, { shareToken, viewerMemberId }) => {
    const group = await groupByToken(ctx, shareToken);
    if (!group) return null;
    const viewer = await memberOf(ctx, group, viewerMemberId);
    const members = await groupMembers(ctx, group._id);
    const names = new Map<Id<"members">, string>(members.map((m) => [m._id, m.displayName]));
    const items = (
      await ctx.db
        .query("wishlistItems")
        .withIndex("by_group", (q) => q.eq("groupId", group._id))
        .take(MAX_ITEMS)
    ).filter((i) => i.status !== "removed");

    const columns = new Map<Id<"members">, Item[]>();
    for (const item of items) {
      const seesClaims = !!viewer && viewer._id !== item.forMemberId;

      const watch = item.url
        ? await ctx.db
            .query("priceWatches")
            .withIndex("by_item", (q) => q.eq("itemId", item._id))
            .first()
        : null;
      let dropPercent: number | undefined;
      let simulated = false;
      if (watch) {
        const snaps = await ctx.db
          .query("priceSnapshots")
          .withIndex("by_watch", (q) => q.eq("watchId", watch._id))
          .order("desc")
          .take(MAX_SNAPSHOTS);
        simulated = snaps[0]?.source === "simulated";
        const peak = Math.max(0, ...snaps.map((s) => s.priceMinor ?? 0));
        if (item.priceMinor !== undefined && peak > 0) {
          const pct = Math.floor(((peak - item.priceMinor) * 100) / peak);
          if (pct >= DROP_PERCENT) dropPercent = pct;
        }
      }
      const fromVoice = item.sourceMessageId ? (await ctx.db.get("messages", item.sourceMessageId))?.kind === "audio" : false;

      const list = columns.get(item.forMemberId) ?? [];
      list.push({
        id: item._id,
        title: item.title,
        notes: item.notes,
        url: item.url,
        imageUrl: item.imageUrl,
        budgetMinor: item.budgetMinor,
        priceMinor: item.priceMinor,
        inStock: item.inStock,
        status: seesClaims ? (item.status as Item["status"]) : "open",
        claimedByMe: seesClaims && item.claimedByMemberId === viewer._id,
        claimedByName: seesClaims && item.claimedByMemberId ? (names.get(item.claimedByMemberId) ?? "Someone") : undefined,
        dropPercent,
        simulated,
        watched: !!watch?.active,
        source: fromVoice ? "voice" : item.url ? "link" : "text",
      });
      columns.set(item.forMemberId, list);
    }

    // Every member gets a column (empty ones invite a first wish), in join order.
    return members
      .filter((m) => !m.senderHash.startsWith("forgotten:") || columns.has(m._id))
      .map((m) => ({ member: { id: m._id, displayName: m.displayName }, items: columns.get(m._id) ?? [] }));
  },
});

export const priceHistory = query({
  args: { shareToken: v.string(), itemId: v.id("wishlistItems") },
  returns: v.array(
    v.object({
      priceMinor: v.optional(v.number()),
      inStock: v.optional(v.boolean()),
      checkedAt: v.number(),
      source: v.optional(snapshotSource),
    }),
  ),
  handler: async (ctx, { shareToken, itemId }) => {
    const group = await groupByToken(ctx, shareToken);
    const item = group ? await ctx.db.get("wishlistItems", itemId) : null;
    if (!group || !item || item.groupId !== group._id) return [];
    const watch = await ctx.db
      .query("priceWatches")
      .withIndex("by_item", (q) => q.eq("itemId", itemId))
      .first();
    if (!watch) return [];
    const snaps = await ctx.db
      .query("priceSnapshots")
      .withIndex("by_watch", (q) => q.eq("watchId", watch._id))
      .order("desc")
      .take(MAX_SNAPSHOTS);
    return snaps.reverse().map((s) => ({ priceMinor: s.priceMinor, inStock: s.inStock, checkedAt: s.checkedAt, source: s.source }));
  },
});

export const balances = query({
  args: { shareToken: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      totalMinor: v.number(),
      nets: v.array(v.object({ name: v.string(), netMinor: v.number() })), // + is owed money, − owes
      transfers: v.array(v.object({ from: v.string(), to: v.string(), amountMinor: v.number() })),
      expenses: v.array(
        v.object({
          id: v.id("expenses"),
          description: v.string(),
          amountMinor: v.number(),
          paidBy: v.string(),
          splitCount: v.number(),
          createdAt: v.number(),
        }),
      ),
    }),
  ),
  handler: async (ctx, { shareToken }) => {
    const group = await groupByToken(ctx, shareToken);
    if (!group) return null;
    const { balances, names, transfers } = await settlement(ctx, group);
    const rows = (
      await ctx.db
        .query("expenses")
        .withIndex("by_group", (q) => q.eq("groupId", group._id))
        .order("desc")
        .take(MAX_EXPENSES)
    ).filter((e) => !e.deleted);
    return {
      totalMinor: rows.reduce((sum, e) => sum + e.amountMinor, 0),
      nets: [...balances.entries()]
        .filter(([, net]) => net !== 0)
        .map(([id, net]) => ({ name: names.get(id) ?? "Former member", netMinor: net }))
        .sort((a, b) => b.netMinor - a.netMinor),
      transfers: transfers.map((t) => ({ from: t.from, to: t.to, amountMinor: t.amountMinor })),
      expenses: rows.map((e) => ({
        id: e._id,
        description: e.description,
        amountMinor: e.amountMinor,
        paidBy: names.get(e.paidByMemberId) ?? "Former member",
        splitCount: e.splitAmong.length,
        createdAt: e.createdAt,
      })),
    };
  },
});

/**
 * Events starting at or after `from` (epoch ms). The board passes "now − 2 h"
 * rounded down to the hour, so the query stays cacheable (no Date.now() here).
 */
export const events = query({
  args: { shareToken: v.string(), from: v.optional(v.number()) },
  returns: v.union(
    v.null(),
    v.array(v.object({ id: v.id("events"), title: v.string(), startsAt: v.number(), location: v.optional(v.string()) })),
  ),
  handler: async (ctx, { shareToken, from = 0 }) => {
    const group = await groupByToken(ctx, shareToken);
    if (!group) return null;
    const rows = await ctx.db
      .query("events")
      .withIndex("by_group_time", (q) => q.eq("groupId", group._id).gte("startsAt", from))
      .take(50);
    return rows.map((e) => ({ id: e._id, title: e.title, startsAt: e.startsAt, location: e.location }));
  },
});

export const activity = query({
  args: { shareToken: v.string(), limit: v.optional(v.number()) },
  returns: v.union(
    v.null(),
    v.array(v.object({ id: v.id("activity"), icon: v.string(), text: v.string(), createdAt: v.number() })),
  ),
  handler: async (ctx, { shareToken, limit }) => {
    const group = await groupByToken(ctx, shareToken);
    if (!group) return null;
    const n = Math.max(1, Math.min(MAX_ACTIVITY, Math.floor(limit ?? 30)));
    const rows = await ctx.db
      .query("activity")
      .withIndex("by_group_time", (q) => q.eq("groupId", group._id))
      .order("desc")
      .take(n);
    return rows.map((a) => ({ id: a._id, icon: a.icon, text: a.text, createdAt: a.createdAt }));
  },
});

/**
 * "I'll get this" on the board (docs/04 §2). The viewer picked who they are
 * with "I am…"; there is no login yet (WorkOS is later), so this trusts the
 * share link like the read-only board does. Same rules as the chat claim.
 */
export const claimFromBoard = mutation({
  args: { shareToken: v.string(), memberId: v.string(), itemId: v.string() },
  returns: v.object({ ok: v.boolean(), message: v.string() }),
  handler: async (ctx, { shareToken, memberId, itemId }) => {
    const group = await groupByToken(ctx, shareToken);
    if (!group) return { ok: false, message: "This board link doesn't work any more." };
    const me = await memberOf(ctx, group, memberId);
    if (!me) return { ok: false, message: "Choose who you are first." };
    const id = ctx.db.normalizeId("wishlistItems", itemId);
    const item = id ? await ctx.db.get("wishlistItems", id) : null;
    if (!item || item.groupId !== group._id || item.status === "removed") return { ok: false, message: "That wish was removed." };
    if (item.forMemberId === me._id) return { ok: false, message: "That's your own wish." };
    if (item.claimedByMemberId) {
      return { ok: false, message: item.claimedByMemberId === me._id ? "You already claimed it." : "Someone else is getting it." };
    }
    await ctx.db.patch("wishlistItems", item._id, { claimedByMemberId: me._id, status: "claimed" });
    // Surprise protection: the feed never says what was claimed or by whom.
    await logActivity(ctx, group._id, "🤫", "A gift was claimed");
    return { ok: true, message: "It's yours to get. The feed only says a gift was claimed." };
  },
});

/**
 * Latest "Family Wrapped" card (docs/03 §9c): Treg's text-free picture plus
 * the numbers code counted, which the board draws on top as HTML.
 */
export const wrapped = query({
  args: { shareToken: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      imageUrl: v.union(v.string(), v.null()),
      createdAt: v.number(),
      stats: v.object({ giftsClaimed: v.number(), giftsBought: v.number(), settledTransfers: v.number(), events: v.number() }),
    }),
  ),
  handler: async (ctx, { shareToken }) => {
    const group = await groupByToken(ctx, shareToken);
    if (!group) return null;
    const card = await ctx.db
      .query("wrappedCards")
      .withIndex("by_group", (q) => q.eq("groupId", group._id))
      .order("desc")
      .first();
    if (!card) return null;
    return { imageUrl: await ctx.storage.getUrl(card.storageId), createdAt: card.createdAt, stats: card.stats };
  },
});
