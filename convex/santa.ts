// Secret Santa (docs/02 §3). The draw itself lands in Day 4 / P4.2; this is
// the only public way to read an assignment: one person, by their own token.
import { v } from "convex/values";
import { query } from "./_generated/server";
import { formatAmount } from "./lib/money";

/** Receiver's display name + budget only. Wrong token or cancelled round → null. */
export const reveal = query({
  args: { revealToken: v.string() },
  returns: v.union(v.null(), v.object({ receiver: v.string(), budget: v.optional(v.string()), groupName: v.string() })),
  handler: async (ctx, { revealToken }) => {
    if (revealToken.length < 16 || revealToken.length > 100) return null;
    const a = await ctx.db
      .query("santaAssignments")
      .withIndex("by_token", (q) => q.eq("revealToken", revealToken))
      .first();
    if (!a) return null;
    const round = await ctx.db.get("santaRounds", a.roundId);
    if (!round || round.status !== "drawn") return null;
    const group = await ctx.db.get("groups", round.groupId);
    const receiver = await ctx.db.get("members", a.receiverId);
    if (!group || !receiver) return null;
    return {
      receiver: receiver.displayName,
      budget: round.budgetMinor !== undefined ? formatAmount(round.budgetMinor, group.currency, group.locale) : undefined,
      groupName: group.name,
    };
  },
});
