// Audit trail of every agent run (docs/02 §1 agentRuns). Internal only.
import { v } from "convex/values";
import { internalMutation } from "./_generated/server";

export const toolCallValidator = v.object({ name: v.string(), args: v.string(), ok: v.boolean() });

export const insert = internalMutation({
  args: {
    messageId: v.id("messages"),
    input: v.string(),
    toolCalls: v.array(toolCallValidator),
    reply: v.optional(v.string()),
    model: v.string(),
    latencyMs: v.number(),
    error: v.optional(v.string()),
  },
  returns: v.id("agentRuns"),
  handler: async (ctx, args) => await ctx.db.insert("agentRuns", { ...args, createdAt: Date.now() }),
});
