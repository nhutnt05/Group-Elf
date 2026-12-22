// Family pilot counts for one group (docs/pilot.md). Counts only: no names,
// phone numbers, ids or message text. The group is picked by its board link.
//
//   npx vite-node scripts/pilot-stats.ts -- <board link or share token> [--since 2026-12-23] [--prod] [--json]
//
// Uses the Convex CLI (`convex run pilot:stats`) with this project's deployment;
// --prod reads the production deployment instead of dev.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2).filter((a) => a !== "--");
const flag = (name: string) => args.includes(name);
const value = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const target = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--since");
if (!target) {
  console.error("Usage: npx vite-node scripts/pilot-stats.ts -- <board link or share token> [--since YYYY-MM-DD] [--prod] [--json]");
  process.exit(1);
}
// "https://group-elf.vercel.app/g/<token>" or the bare token.
const shareToken = target.match(/\/g\/([^/?#]+)/)?.[1] ?? target;
const sinceText = value("--since");
const since = sinceText ? Date.parse(sinceText) : undefined;
if (sinceText && Number.isNaN(since)) {
  console.error(`Can't read --since "${sinceText}" (use YYYY-MM-DD).`);
  process.exit(1);
}

// Run the CLI's own entry with node: no shell, so the JSON argument needs no quoting.
const cli = fileURLToPath(new URL("../node_modules/convex/bin/main.js", import.meta.url));
const out = execFileSync(
  process.execPath,
  [cli, "run", "pilot:stats", JSON.stringify({ shareToken, ...(since !== undefined ? { since } : {}) }), ...(flag("--prod") ? ["--prod"] : [])],
  { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
);
const stats = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1) || "null") as Record<string, unknown> | null;
if (!stats) {
  console.error("No group with that board link on this deployment (dev unless --prod).");
  process.exit(1);
}
if (flag("--json")) {
  console.log(JSON.stringify(stats, null, 2));
  process.exit(0);
}

type Counts = Record<string, number>;
const s = stats as {
  since: number | null;
  truncated: boolean;
  people: { inChat: number; onBoardOnly: number; forgotten: number };
  messages: { total: number; byKind: Counts; byStatus: Counts };
  agent: { runs: number; modelErrors: number; medianReplyMs: number | null; tools: Counts; toolFailures: Counts };
  voiceNotes: { received: number; transcribed: number; failed: number; medianReplyMs: number | null };
  wishlist: { added: number; byStatus: Counts; withLink: number };
  expenses: { added: number; undone: number };
  settleUps: number;
  events: number;
  secretSanta: { rounds: number };
  giftIdeaLists: number;
  wrappedCards: number;
  factsNoted: number;
  paused: boolean;
};
const list = (c: Counts) =>
  Object.entries(c)
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${k} ${n}`)
    .join(", ") || "none";
const secs = (ms: number | null) => (ms === null ? "n/a" : `${(ms / 1000).toFixed(1)} s`);

console.log(
  [
    `| What | Count |`,
    `|---|---|`,
    `| Since | ${s.since ? new Date(s.since).toISOString().slice(0, 10) : "the start"} |`,
    `| People in the chat / on the board only / forgotten | ${s.people.inChat} / ${s.people.onBoardOnly} / ${s.people.forgotten} |`,
    `| Messages stored | ${s.messages.total} (${list(s.messages.byKind)}) |`,
    `| Messages handled by the agent | ${s.agent.runs} (status: ${list(s.messages.byStatus)}) |`,
    `| Tool calls | ${list(s.agent.tools)} |`,
    `| Tool calls that returned ok=false | ${list(s.agent.toolFailures)} |`,
    `| Model errors | ${s.agent.modelErrors} |`,
    `| Median reply time, text | ${secs(s.agent.medianReplyMs)} |`,
    `| Voice notes received / transcribed / failed | ${s.voiceNotes.received} / ${s.voiceNotes.transcribed} / ${s.voiceNotes.failed} |`,
    `| Median reply time, voice | ${secs(s.voiceNotes.medianReplyMs)} |`,
    `| Wishlist items added | ${s.wishlist.added} (${list(s.wishlist.byStatus)}; ${s.wishlist.withLink} with a link) |`,
    `| Expenses added / undone | ${s.expenses.added} / ${s.expenses.undone} |`,
    `| Settle-ups asked ("who owes whom") | ${s.settleUps} |`,
    `| Events | ${s.events} |`,
    `| Secret Santa draws | ${s.secretSanta.rounds} |`,
    `| Gift idea lists | ${s.giftIdeaLists} |`,
    `| Family Wrapped cards | ${s.wrappedCards} |`,
    `| Facts noted | ${s.factsNoted} |`,
    ...(s.paused ? [`| Group is paused (@elf stop) | yes |`] : []),
  ].join("\n"),
);
if (s.truncated) console.warn("\nNote: a table hit the 5,000-row cap; counts are lower bounds.");
