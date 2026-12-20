"use node";
// Agent evaluation (docs/03 §1.5): `npm run eval` → this action on the dev
// deployment, using its AGENT_MODEL and provider key. Tools are stubs here:
// nothing is written; we only score which tool the model picks and with what.
// Targets: ≥ 90% correct tool, 100% no money invented.
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import { ok } from "../activity";
import data from "./evals.json";
import { buildAgent, type Executors, MAX_STEPS } from "./mastra";
import { buildPrompt } from "./prompts";
import { TOOL_NAMES, type ToolName, quotedFrom } from "./toolSpecs";
import { scoreCase } from "./evalScore";

type Case = {
  id: string;
  lang: string;
  currency: string;
  text: string;
  tool: string;
  args?: Record<string, string>;
  ask?: boolean;
};

export const run = internalAction({
  args: { model: v.optional(v.string()), only: v.optional(v.string()) },
  returns: v.object({
    model: v.string(),
    total: v.number(),
    errors: v.number(),
    toolAccuracy: v.number(),
    argsAccuracy: v.number(),
    noMoneyInvented: v.number(),
    table: v.string(),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{ model: string; total: number; errors: number; toolAccuracy: number; argsAccuracy: number; noMoneyInvented: number; table: string }> => {
    const model: string | null = args.model ?? (await ctx.runQuery(internal.agent.data.agentModel, {}));
    if (!model) throw new Error("Set AGENT_MODEL (npx convex env set AGENT_MODEL provider/model) or pass {\"model\": ...}");
    const cases = (data.cases as Case[]).filter((c) => !args.only || c.id.startsWith(args.only));

    const rows: string[] = ["| id | expected | got | tool | args | money | reply |", "|---|---|---|---|---|---|---|"];
    let toolOk = 0;
    let argsOk = 0;
    let moneyOk = 0;
    let errors = 0;

    for (const c of cases) {
      const calls: Array<{ name: ToolName; args: Record<string, unknown> }> = [];
      const executors = Object.fromEntries(
        TOOL_NAMES.map((name) => [
          name,
          async (a: Record<string, unknown>) => {
            calls.push({ name, args: a });
            return ok(name === "none" ? "Nothing to do. Stay silent." : "Saved.");
          },
        ]),
      ) as Executors;
      const prompt = buildPrompt({
        group: { name: data.group.name, currency: c.currency, locale: c.lang },
        members: data.group.members,
        speaker: data.group.speaker,
        recent: [],
        text: c.text,
        urls: [],
      });

      let reply = "";
      let error = "";
      try {
        const res = await buildAgent(model, executors).generate(prompt, { maxSteps: MAX_STEPS });
        reply = res.text.trim();
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      }
      const scored = scoreCase(c, calls, (amount) => quotedFrom(amount, c.text));
      // A case whose model call failed did not answer: never count it as right,
      // even when the expected action is "none".
      const s = error ? { ...scored, tool: false, args: false } : scored;
      if (error) errors++;
      if (s.tool) toolOk++;
      if (s.args) argsOk++;
      if (s.money) moneyOk++;
      // Slice by code point: cutting an emoji in half breaks the JSON return value.
      const cell = (x: string) => Array.from(x.replace(/\|/g, "/").replace(/\n/g, " ")).slice(0, 70).join("");
      rows.push(
        `| ${c.id} | ${c.tool} | ${s.got} ${cell(s.gotArgs)} | ${s.tool ? "✅" : "❌"} | ${s.args ? "✅" : "❌"} | ${s.money ? "✅" : "❌"} | ${cell(error ? `ERROR ${error}` : reply)} |`,
      );
    }

    const pct = (n: number) => Math.round((1000 * n) / Math.max(1, cases.length)) / 10;
    const summary = {
      model,
      total: cases.length,
      errors,
      toolAccuracy: pct(toolOk),
      argsAccuracy: pct(argsOk),
      noMoneyInvented: pct(moneyOk),
      table: rows.join("\n"),
    };
    console.log(summary.table);
    console.log(`${errors} model errors · tool ${summary.toolAccuracy}% · args ${summary.argsAccuracy}% · no money invented ${summary.noMoneyInvented}% (${model})`);
    return summary;
  },
});
