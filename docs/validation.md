# Validation record

What was tested, when, on what, and what came out. Every number here was measured;
anything not measured says so. Deployment: Convex **dev** (`enduring-mole-399`).
The production deployment exists but has not been deployed or configured yet, so
**nothing below was measured on production**.

## 1. Money: settle-up never loses a cent

| What | Date | Result |
|---|---|---|
| `scripts/settle-proof.ts`: 10,000 random groups (2–8 people, up to 30 expenses each, amounts up to 1,000,000,000 minor units, random splits and deletions), fast-check seed `20261220` | 2026-12-20 | **10,000 / 10,000 pass, 0 minor units lost.** In every group: balances sum to 0, every transfer is a positive whole amount between two different people, the transfers clear every balance exactly, and there are at most n − 1 transfers. |
| Payments saved, same 10,000 groups | 2026-12-20 | Paying back each person who paid for you would take **50,389** payments; GroupElf's settle-up needs **27,515** (45% fewer). Largest single saving: 8 people, 8 expenses, **35 payments → 7 transfers**. |
| Unit suite (`npm test`, includes a 1,000-case version of the same property) | 2026-12-20 | 388 / 388 pass |

Reproduce: `npx vite-node scripts/settle-proof.ts 10000 20261220`.
"Without GroupElf" counts one payment per (debtor, payer) pair across the expenses,
which is how a group settles when nobody nets the debts.

## 2. Agent: right action, no invented money

`npm run eval` runs the 38 cases in `convex/agent/evals.json` (19 English, 19 Vietnamese)
against the real model through the Mastra gateway.
Tools are stubs during the eval; it scores which tool the model picked, its arguments,
and whether every amount it passed is copied from the message.

| Run | Date | Result |
|---|---|---|
| **Full eval, `mastra/anthropic/claude-haiku-5.5` (the live model since 2026-12-20)** | 2026-12-20 | **38 / 38 right tool (100%), 36 / 38 right arguments (94.7%), 0 invented amounts, 0 model errors.** The 2 argument misses (vi07, vi08) translated the person's name ("mẹ" → "Mom", "Bố" → "Dad"); the tool still resolves both through member aliases. |
| Full eval, `mastra/anthropic/claude-opus-5.5` | 2026-12-20 | **Incomplete.** The first 29 cases (en01–en15, vi01–vi14) ran: **29 / 29 right tool, 29 / 29 right arguments, 0 invented amounts.** After that the Mastra gateway returned `402 organization_budget_insufficient` for every call, so the last 9 cases (vi15, en16–en19, vi16–vi19: Secret Santa, Wrapped, gift ideas) have no result. |
| Same 38 cases on `mastra/anthropic/claude-sonnet-5.5` | 2026-12-20 | **No result.** Every call got `402`: the remaining budget covers Haiku calls but not Sonnet or Opus. |
| Single case en01 | 2026-12-19 | Right tool, right arguments, money quoted |

Scoring fix found during this run: a case whose model call failed used to count as right
when the expected action was "none". `convex/agent/evals.ts` now scores every failed call
as wrong and reports `errors`. The Opus numbers above count only the 29 cases that ran
without an error.

Opus 5.5 reserves more budget per call than the account had left, so the live model on
dev is now Haiku 5.5 (`npx convex env set AGENT_MODEL mastra/anthropic/claude-haiku-5.5`).
A failed model call is logged (`agentRuns.error`, Sentry) and, since this validation, the
chat gets a short note ("Couldn't do that just now, try again in a minute") instead of silence.

## 3. Reply latency

Measured 2026-12-20 on the **dev** deployment (production is not deployed), through the
public web chat, one message at a time, model `mastra/anthropic/claude-haiku-5.5`.
Latency = message stored → reply ready to deliver (`messages._creationTime` →
`outbox.sentAt`). On the web channel the reply appears in the chat at that moment; for
iMessage, Photon's delivery time would come on top and has not been measured.

| | Runs | Replied | p50 | Fastest | Slowest |
|---|---|---|---|---|---|
| Text | 10 | 10 | **2.8 s** | 2.3 s | 4.5 s |
| Voice note (5–6 s of speech, WAV, AssemblyAI then the agent) | 10 | 10 | **5.8 s** | 5.3 s | 16.9 s |

The messages were 4 wishlist adds, 3 expenses, 2 balance questions and 1 question the
agent has no tool for ("what's on Mom's wishlist?"); voice notes said the same lines,
made with Windows text-to-speech. All 20 picked the expected tool. The 16.9 s voice run
spent 5.9 s in the agent; the other 11 s passed before the run started and is not
explained yet. One real run of each kind is in `docs/proof/run-trace.json`.

Found while measuring: an expense "split with everyone" is split among the 4 people in
the chat (Grandma is on the board but not in the chat), and the model's reply then
doubts the split ("the group has 5 members, so the split may be off"). The amounts are
right; the wording is confusing.

## 4. Features tried live (dev deployment, web channel)

| Feature | Date | Result |
|---|---|---|
| Web chat → same ingest/agent pipeline → wishlist for Mom and Dad, board updates live | before 2026-12-20 (P4.3/P4.4 build) | Pass |
| "Family Wrapped" card: Treg (`flux-schnell`) image stored and shown on the board | before 2026-12-20 (P4.3/P4.4 build) | Pass, $0.003 per image |
| Gift ideas, USD demo: "@elf gift ideas for Emma under $40" | 2026-12-20 | 3 ideas with prices read from eBay listing pages ($25.29, $5.00, $5.00), all under budget |
| "@elf add 1" after the list | 2026-12-20 | Added to Emma's wishlist with its scraped price ($25.29) and a price watch |
| Gift ideas, VND: Tiki search page through Firecrawl JSON mode | before 2026-12-20 (P4.3/P4.4 build) | 8 priced products in about 30 s |
| Gift ideas through Firecrawl web search (USD) | 2026-12-20 | Only 1 priced idea; replaced by shop search pages |
| Simulated price drop on the demo board | 2026-12-20 | Shows −18% and labels it "Simulated price drop" |
| Anchor Browser fallback | before 2026-12-20 (P4.3/P4.4 build) | **Not working**: `402 Insufficient credits balance` |

## 5. Not tested live (honest limitations)

- **The real iMessage path.** Signature checks pass with signed test deliveries
  (forged → 401, 10-minute-old → 401), and `spectrum-ts` bundles in a Convex Node action,
  but a message from a real iMessage group reaching the webhook, a reply going back
  through Photon, voice notes from iMessage, and the private Secret Santa reveal have not
  been seen end to end (docs/07 §1, gates G1–G3, G5).
- **Voice notes**: transcription code runs on the web path, but no live voice run has been recorded.
- **Production**: not deployed.
- **Supermemory, WorkOS, Composio**: planned, not wired. Gift ideas read facts from the
  local `memories` table instead of Supermemory.
- **Gift ideas** depend on what the shop's search page shows; eBay titles can be cut off.
- **Model**: the live agent runs on Haiku 5.5 because the gateway budget could not cover Opus 5.5 calls.
- **Env vars in Node actions**: on dev, `"use node"` actions kept an old `AGENT_MODEL` after
  `npx convex env set`; the agent now reads it in a default-runtime mutation (docs/07 §6).
