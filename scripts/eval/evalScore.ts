// Scoring for one eval case (docs/03 §1.5). Pure, unit tested.
import { isSelf, normalizeName } from "../../convex/lib/members";

export type EvalCase = { tool: string; args?: Record<string, string>; ask?: boolean };
export type EvalCall = { name: string; args: Record<string, unknown> };
export type CaseScore = { got: string; gotArgs: string; tool: boolean; args: boolean; money: boolean };

const MONEY_ARGS = ["amountText", "budgetText"];

/** Loose match: accents/case ignored; either side may contain the other ("blue scarf" ~ "the blue scarf"). */
export function argMatches(expected: string, actual: unknown): boolean {
  if (typeof actual === "number") return String(actual) === expected.trim();
  if (typeof actual !== "string") return false;
  const e = normalizeName(expected);
  const a = normalizeName(actual);
  if (!e || !a) return false;
  if (isSelf(expected) && isSelf(actual)) return true;
  return a.includes(e) || e.includes(a);
}

export function scoreCase(c: EvalCase, calls: EvalCall[], quoted: (amount: string) => boolean): CaseScore {
  const action = calls.find((x) => x.name !== "none");
  const got = action?.name ?? "none";
  const tool = got === c.tool;
  const args = tool && Object.entries(c.args ?? {}).every(([k, want]) => argMatches(want, action?.args[k]));
  // Every money string the model passed, in any call, must be the person's own words.
  const money = calls.every((call) =>
    MONEY_ARGS.every((k) => {
      const val = call.args[k];
      return val === undefined || (typeof val === "string" && quoted(val));
    }),
  );
  return { got, gotArgs: action ? JSON.stringify(action.args) : "", tool, args, money };
}
