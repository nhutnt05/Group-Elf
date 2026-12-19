// Placeholder for the agent (docs/03 §1). Day 2 / P2.2 replaces this with a
// "use node" action that runs the Mastra agent. Until then a queued message is
// marked done without any reply, so nothing is sent on the agent's behalf.
import { v } from "convex/values";
import { internalMutation } from "../_generated/server";

export const run = internalMutation({
  args: { messageId: v.id("messages") },
  returns: v.null(),
  handler: async (ctx, { messageId }) => {
    const msg = await ctx.db.get("messages", messageId);
    if (msg && msg.status === "queued") await ctx.db.patch("messages", messageId, { status: "done" });
    return null;
  },
});
