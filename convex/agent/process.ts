"use node";
// agent.process (docs/01 §3 step 4, docs/03 §1): context → should we answer?
// → Mastra agent with tools → reply (≤ 280 chars) via the outbox → agentRuns.
// Scheduled by messages.ingest for every stored group message.
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { env, internalAction } from "../_generated/server";
import { fail, ok, type ToolResult } from "../activity";
import { shouldRespond } from "../lib/respond";
import { truncateReply } from "../lib/text";
import { buildAgent, type Executors, MAX_STEPS } from "./mastra";
import { buildPrompt } from "./prompts";
import { quotedFrom } from "./toolSpecs";

type Call = { name: string; args: string; ok: boolean };

export const run = internalAction({
  args: { messageId: v.id("messages") },
  returns: v.null(),
  handler: async (ctx, { messageId }) => {
    const c = await ctx.runMutation(internal.agent.data.begin, { messageId });
    if (!c) return null;

    // Voice notes are transcribed in Day 3 / P3.1 (AssemblyAI); until then
    // there is nothing to act on.
    if (c.kind === "audio" && !c.text) {
      await ctx.runMutation(internal.agent.data.finish, { messageId, status: "ignored" });
      return null;
    }
    if (!shouldRespond({ kind: c.kind, text: c.text, urls: c.urls }).respond) {
      await ctx.runMutation(internal.agent.data.finish, { messageId, status: "ignored" });
      return null;
    }

    const model = env.AGENT_MODEL ?? "";
    const started = Date.now();
    const calls: Call[] = [];
    const base = { groupId: c.groupId, speakerId: c.speakerId, sourceMessageId: c.messageId };

    // Every tool goes through here, so the audit log sees exactly what ran.
    const record =
      (name: string, fn: (a: Record<string, unknown>) => Promise<ToolResult>) =>
      async (a: Record<string, unknown>): Promise<ToolResult> => {
        let result: ToolResult;
        try {
          result = await fn(a);
        } catch (err) {
          result = fail(`Tool error: ${err instanceof Error ? err.message : String(err)}`);
        }
        calls.push({ name, args: JSON.stringify(a).slice(0, 1000), ok: result.ok });
        return result;
      };
    const str = (x: unknown) => (typeof x === "string" ? x : undefined);
    // Money guard: an amount the model passes must be in the person's words.
    const quoted = (amount: string | undefined) => amount === undefined || quotedFrom(amount, c.text);

    const executors: Executors = {
      addWishlistItem: record("addWishlistItem", async (a) =>
        quoted(str(a.budgetText))
          ? await ctx.runMutation(internal.wishlist.add, {
              ...base,
              forMember: str(a.forMember) ?? "",
              title: str(a.title) ?? "",
              notes: str(a.notes),
              budgetText: str(a.budgetText),
              url: str(a.url) ?? c.urls[0],
            })
          : fail("That budget isn't in the message. Ask for the budget."),
      ),
      claimItem: record("claimItem", async (a) =>
        await ctx.runMutation(internal.wishlist.claim, { ...base, itemTitle: str(a.itemTitle) ?? "", forMember: str(a.forMember) ?? "" }),
      ),
      addExpense: record("addExpense", async (a) =>
        quoted(str(a.amountText) ?? "")
          ? await ctx.runMutation(internal.expenses.add, {
              ...base,
              amountText: str(a.amountText) ?? "",
              description: str(a.description) ?? "",
              paidBy: str(a.paidBy),
              splitAmong: Array.isArray(a.splitAmong) ? a.splitAmong.filter((x): x is string => typeof x === "string") : undefined,
            })
          : fail("That amount isn't in the message. Ask how much."),
      ),
      getBalances: record("getBalances", async () => await ctx.runQuery(internal.expenses.balancesForAgent, { groupId: c.groupId })),
      undoLastExpense: record("undoLastExpense", async () => await ctx.runMutation(internal.expenses.undoLast, base)),
      addEvent: record("addEvent", async (a) =>
        await ctx.runMutation(internal.events.add, {
          ...base,
          title: str(a.title) ?? "",
          whenText: str(a.whenText) ?? "",
          location: str(a.location),
        }),
      ),
      none: record("none", async () => ok("Nothing to do. Stay silent.")),
    };

    const input = buildPrompt(c);
    try {
      if (!model) throw new Error("AGENT_MODEL is not set (npx convex env set AGENT_MODEL provider/model)");
      const response = await buildAgent(model, executors).generate(input, { maxSteps: MAX_STEPS });
      const acted = calls.some((call) => call.name !== "none");
      const text = response.text.trim();
      // Silent only when the model chose "none". A tool result or a follow-up
      // question ("how much was it?") without a tool is sent.
      const silent = calls.length > 0 ? !acted : !text;
      const reply = !silent && text ? truncateReply(text) : undefined;
      await ctx.runMutation(internal.agentRuns.insert, { messageId, input, toolCalls: calls, reply, model, latencyMs: Date.now() - started });
      await ctx.runMutation(internal.agent.data.finish, { messageId, status: reply || acted ? "done" : "ignored", reply });
    } catch (err) {
      const error = (err instanceof Error ? err.message : String(err)).slice(0, 500);
      console.error(`[agent] run failed: ${error}`);
      await ctx.runMutation(internal.agentRuns.insert, {
        messageId,
        input,
        toolCalls: calls,
        model: model || "(unset)",
        latencyMs: Date.now() - started,
        error,
      });
      await ctx.runMutation(internal.agent.data.finish, { messageId, status: "failed" });
    }
    return null;
  },
});

