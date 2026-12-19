// Public, read-only board queries (docs/02 §3). Anyone with the share link
// can call these, so the `returns` validators are the privacy contract:
// display names only — never senderHash, never a phone number or DM space.
import { v } from "convex/values";
import { query } from "./_generated/server";

const MAX_MEMBERS = 200;

export const getGroup = query({
  args: { shareToken: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      name: v.string(),
      currency: v.string(),
      locale: v.union(v.literal("en"), v.literal("vi")),
      paused: v.boolean(),
      members: v.array(v.object({ id: v.id("members"), displayName: v.string() })),
    }),
  ),
  handler: async (ctx, { shareToken }) => {
    const group = await ctx.db
      .query("groups")
      .withIndex("by_share", (q) => q.eq("shareToken", shareToken))
      .first();
    if (!group) return null;
    const members = await ctx.db
      .query("members")
      .withIndex("by_group", (q) => q.eq("groupId", group._id))
      .take(MAX_MEMBERS);
    return {
      name: group.name,
      currency: group.currency,
      locale: group.locale,
      paused: group.paused,
      members: members.filter((m) => !m.isBot).map((m) => ({ id: m._id, displayName: m.displayName })),
    };
  },
});
