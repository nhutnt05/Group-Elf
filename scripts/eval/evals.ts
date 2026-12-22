// Agent evaluation (docs/03 §1.5): `npm run eval` runs this file locally with
// vite-node. It uses the same agent as production (convex/agent/mastra.ts) with
// stub tools: nothing is written; we only score which tool the model picks and
// with what. Targets: ≥ 90% correct tool, 100% no money invented.
//
// Model and provider keys: taken from your shell if set, otherwise read from
// the dev deployment (`npx convex env list --include-values`) into this
// process only. Values are never printed or written to disk.
//   npm run eval                       all cases, AGENT_MODEL
//   npm run eval -- --only vi          cases whose id starts with "vi"
//   npm run eval -- --model mastra/anthropic/claude-haiku-5.5
import { execSync } from "node:child_process";
import { ok } from "../../convex/activity";
import { buildAgent, type Executors, MAX_STEPS } from "../../convex/agent/mastra";
import { buildPrompt } from "../../convex/agent/prompts";
import { TOOL_NAMES, type ToolName, quotedFrom } from "../../convex/agent/toolSpecs";
import data from "./evals.json";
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

export type EvalSummary = {
  model: string;
  total: number;
  errors: number;
  toolAccuracy: number;
  argsAccuracy: number;
  noMoneyInvented: number;
  table: string;
};

/** Env vars the agent needs: the model id, provider keys and base URLs. */
const NEEDED = /^(AGENT_MODEL|[A-Z0-9_]+_API_KEY|[A-Z0-9_]+_BASE_URL)$/;

/** Fills missing model/provider env vars from the dev deployment. Prints names only. */
function loadDeploymentEnv(): void {
  let out = "";
  try {
    out = execSync("npx convex env list --include-values", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    console.warn("Could not read the deployment env (is `npx convex dev` set up?); using the shell env only.");
    return;
  }
  const loaded: string[] = [];
  for (const line of out.split(/\r?\n/)) {
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const name = line.slice(0, eq);
    if (!NEEDED.test(name) || process.env[name]) continue;
    process.env[name] = line.slice(eq + 1);
    loaded.push(name);
  }
  if (loaded.length) console.log(`Loaded from the dev deployment: ${loaded.join(", ")}`);
}

export async function runEval(opts: { model?: string; only?: string }): Promise<EvalSummary> {
  const model = opts.model ?? process.env.AGENT_MODEL;
  if (!model) throw new Error("Set AGENT_MODEL (npx convex env set AGENT_MODEL provider/model) or pass --model provider/model");
  const cases = (data.cases as Case[]).filter((c) => !opts.only || c.id.startsWith(opts.only));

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
}

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

loadDeploymentEnv();
runEval({ model: argValue("--model"), only: argValue("--only") }).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
