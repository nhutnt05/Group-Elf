# PROMPTS.md — paste these into your AI coding agent (Claude Code / Codex / Cursor)

How to use: put this repo's `docs/`, `AGENTS.md` (copy to `CLAUDE.md`) in an empty folder, open your coding agent there, then paste **P0 once**, then one prompt at a time per day. Don't paste the next prompt until the previous one prints "files changed / how to verify / open questions" and you have checked it.

Times are ICT (Bangkok). Build Break week closes **Monday 14:59 ICT**. Plan: Week 1 is skipped (RentStar). Start Day 1 on **Mon Dec 21**, submit to **Week 2 by Mon Dec 28 14:59 ICT** (target Sun Dec 27 20:00). Rule: the app must be new (started ≥ Dec 14) — create the repo fresh on Day 1, copy no code from older projects.

---

## P0 — Master kickoff prompt (paste once, at the start)
```
You are my senior full-stack engineer for a hackathon project called GroupElf, built for Build Break (https://buildbreak.sh),
a Convex hackathon judged by partner engineers and AI agents that READ THE REPO to confirm real partner usage.

Before doing anything:
1. Read AGENTS.md and every file in docs/ fully. Follow AGENTS.md hard rules at all times.
2. Install the Build Break skill: download these into .claude/skills/buildbreak/ (keep the folder structure):
   - https://raw.githubusercontent.com/waynesutton/buildbreak/main/skills/buildbreak/SKILL.md
   - https://raw.githubusercontent.com/waynesutton/buildbreak/main/skills/buildbreak/references/log-format.md
   - https://raw.githubusercontent.com/waynesutton/buildbreak/main/skills/buildbreak/references/partners.md
3. Summarise back to me in ≤ 15 lines: the product, the MUST scope, the Day-1 gates G1–G5, and the hard rules.
   Then list any contradictions or gaps you see in the docs. Do not write code yet.

Working style for the whole project:
- Fetch the official doc page (docs/06_RESOURCES.md) before writing any partner SDK call. Quote the doc line you relied on
  in your summary. Never guess method names, env var names or versions.
- Deterministic core: LLM extracts intent + raw strings; code in convex/lib parses money, splits, settles, draws Santa.
- Every partner SDK must be used in a real code path (not just installed).
- Small Conventional Commits only when I say "commit". Never push, deploy or submit unless I ask.
- End every task with: files changed, exact commands to verify, open questions.
- After each work session, run the Build Break skill to update hackathon.md.
```

---

## Day 1 — Setup + verify partner APIs (gates)
### P1.1 Scaffold
```
Day 1 / P1. Scaffold the repo exactly per docs/01 §6:
- npm create convex@latest style setup with Vite + React + TypeScript + Tailwind in web/ (or root app if simpler — tell me
  which and why), convex/ at root, vitest + convex-test + fast-check configured, eslint with official Convex rules,
  .env.example with variable NAMES from docs/01 §7, .gitignore (env files, node_modules), CI workflow (typecheck, test, gitleaks).
- Implement convex/schema.ts exactly as docs/02 §1 (all tables + indexes).
- Add GET /health in convex/http.ts.
Run npx convex dev once and typecheck. Report.
```
### P1.2 Day-1 gates
```
Day 1 / P2. Verify gates G1–G5 from docs/01 §5 BEFORE building features.
For each gate: fetch the relevant Photon / Mastra docs pages, write the smallest possible spike in spikes/<gate>.ts,
tell me exactly what to run and what credentials to set (I will set secrets with npx convex env set myself), then
record result (YES/NO + evidence + doc quote) in docs/07_DAY1_RESULTS.md. Decide: Convex-native path or bridge worker
for inbound, outbound, and agent. Update docs/01 if the decision changes the architecture.
Specifically: receive one message from an iMessage GROUP and one DM, print space id / sender id / content type,
send a reply, receive a voice note and show how to get the audio bytes.
```
### P1.3 Pure libraries
```
Day 1 / P3. Implement convex/lib/money.ts, settle.ts, santa.ts, priceRule.ts, text.ts exactly per docs/02 §2 with full
vitest tests, including every parse example listed (VND "1tr2", "1.200.000", "500k", "500 nghìn"; USD "$45", "45.50";
EUR "45,50 €") and fast-check property tests: settle-up clears balances exactly; derangement never self-assigns and
respects exclusions. All tests green. Report coverage for convex/lib.
```

## Day 2 — Ingest pipeline + agent
### P2.1 Ingest + outbox
```
Day 2 / P1. Implement the inbound path chosen in docs/07_DAY1_RESULTS.md:
- POST /photon/webhook httpAction with Photon signature verification (raw body, timestamp ≤ 5 min, HMAC,
  constant-time compare — follow Photon's verifying-signatures doc) OR the bridge/ worker if the gates said so.
- internal mutation messages.ingest: upsert group by photonSpaceId (create shareToken 24+ chars, default currency VND,
  locale vi), upsert member by (groupId, senderHash), insert message, idempotent on photonMessageId, schedule
  internal.agent.process.
- outbox table + outbox.enqueue (dedupe) + sendOutbox action + retry cron (docs/02 §6).
- On first message in a new group, enqueue the privacy welcome notice from docs/02 §4.1 plus the board link
  "<live url>/g/<shareToken>".
- Privacy & safety per docs/02 §4.1: store only senderHash = HMAC(sender id, SENDER_HASH_SECRET) — never the raw phone/email;
  handle "@elf stop / start / forget me / privacy" (+ Vietnamese forms) in code BEFORE the agent; quiet hours defer
  proactive outbox messages.
convex-test: idempotency, privacy (no senderHash/dmSpaceId from public queries, no raw phone anywhere), pause, forget-me
(balances still settle exactly), quiet hours. Report.
```
### P2.2 Mastra agent + core tools
```
Day 2 / P2. Implement convex/agent/ per docs/03 §1: Mastra Agent (@mastra/core) with prompts.ts and tools
addWishlistItem, claimItem, addExpense, getBalances, undoLastExpense, addEvent (chrono-node), none.
Tools receive strings; parse via convex/lib; call internal mutations; every board-changing mutation writes an activity row.
agent.process: build context (docs/03 §1.2), apply the "should respond" rules (docs/01 §3 step 4), run agent,
enqueue reply ≤ 280 chars in the message language, write agentRuns (tool calls, latency, model, error).
Add convex/agent/evals.json (30 cases EN/VI per docs/03 §1.5) and npm run eval. Run evals and show the score table.
```

## Day 3 — Voice + links + price watch
### P3.1 AssemblyAI
```
Day 3 / P1. Fetch AssemblyAI docs, then implement convex/integrations/assemblyai.ts: audio from the Photon message →
Convex file storage → transcribe with language detection (EN/VI) → save transcript → agent runs on transcript.
30 s timeout fallback reply. Show the 🎙️ source on created items/activity. Give me a manual test script with my phone.
```
### P3.2 Firecrawl + price watch
```
Day 3 / P2. Fetch Firecrawl docs, then implement convex/integrations/firecrawl.ts scrapeProduct(url) with structured
JSON extraction {title, price, currency, inStock, imageUrl}; price parsed by money.ts. Then fetch
https://docs.anchorbrowser.io/skill.md and add convex/integrations/anchor.ts as the FALLBACK per docs/03 §9a
(perform-web-task with the same JSON schema, delete session in finally, snapshot.source = "anchor"). On link in a message: scrape,
attach to the right wishlist item (or ask "Who is this for?"), create priceWatch. Cron priceWatch.run every 6h using
priceRule.shouldNotify, writing priceSnapshots and enqueuing "📉 ..." messages. Add demo.forcePriceCheck with
optional fakePriceMinor (simulated). Tests for the watcher logic with a mocked scraper.
```

## Day 4 — Web board + Secret Santa + Sentry + deploy
### P4.1 Board
```
Day 4 / P1. Read docs/04 and the frontend-design guidance if available. Build the web board: routes /, /g/:shareToken,
/santa/:revealToken; components listed in docs/04 §4; public queries board.* from docs/02 §3 (shareToken-gated,
surprise protection via ?me=). Mobile-first 375px, festive design tokens from docs/04 §3, snow toggle off by default,
new activity animates in. No phone ids or Santa assignments in any response.
```
### P4.2 Secret Santa + Sentry + deploy
```
Day 4 / P2. Implement startSecretSanta tool: draw with lib/santa.ts using crypto RNG, store round + assignments, send each
participant privately (DM if gate G5 = YES, else a private /santa/<revealToken> link per person — explain the UX),
group message only says "🎅 Drawn! Check your DMs". Add Sentry (@sentry/react in web, @sentry/node in node actions;
ids only, never message text). Then give me exact steps to deploy: npx convex deploy, web to Vercel with env names,
Photon webhook URL pointing to production. Write demo.seed / demo.reset per docs/02 §7.
```

### P4.3 "Try it now" web chat + public demo (MUST — judges can't join our iMessage group)
```
Day 4 / P3. Read docs/08 §3–4 (A1, A2). Add a `web` channel next to `imessage`: a "Try it now" fake group chat on the
landing page with 3 demo members (pick who you are), text input + browser voice recording (→ Convex storage → AssemblyAI).
Messages go through the SAME messages.ingest → agent.process → outbox path (outbox delivers to the web chat instead of
Photon). Show the live demo board side by side. Rate-limit per browser (e.g. 20 messages / 10 min) with
@convex-dev/rate-limiter, and a cron that resets the demo group every hour. Then fetch Treg docs (https://treg.to/docs,
https://treg.to/skill.md) and add convex/integrations/treg.ts + the wrapItUp tool per docs/03 §9c: "@elf wrap it up" →
festive "Family Wrapped" card image; the real numbers are overlaid as HTML on the board, never drawn by the model.
Landing per docs/04 §1: one-line pitch, "▶ Watch the 27 s demo" primary button (video file added on Day 5), persistent
"Watch demo" header button.
```
### P4.4 Gift ideas (SHOULD — only if P4.1–P4.3 are done and deployed)
```
Day 4 / P4. Implement the suggestGifts tool per docs/03 §1.3: "@elf ideas for Linh under 500k" → recall facts
(Supermemory if wired, else local memories table) → Firecrawl search/scrape of shops (Anchor fallback) → 3 ideas with REAL
scraped prices within budget, excluding items that conflict with known facts (e.g. allergies). Reply "@elf add 2" adds
idea 2 to the wishlist. Add 4 eval cases (2 EN, 2 VI). Prices must come from scraped data, never from the model.
```

## Day 5 — Polish, README, hackathon.md, demo, submit
### P5.0 Numbers + proof pack (MUST)
```
Day 5 / P0. Read docs/08 §2 and §4 (A3, A4). Produce real numbers and a proof pack:
1. Run npm run eval and record the score (right action, invented amounts = must be 0).
2. Run the settle-up property test with 10,000 cases and record the result + an example "N transfers → M".
3. Measure text and voice reply latency p50 on production (10 runs each).
4. Write docs/validation.md (what was tested live, date, result, honest limitations),
   docs/proof/run-trace.json (one real message → tool calls → reply, phone ids redacted), docs/qa.md (8 judge questions
   with honest answers), an SVG architecture diagram in docs/diagrams/, desktop + mobile screenshots in docs/screenshots/.
5. Give me a one-line pitch that contains the best number.
Never invent a number: if something wasn't measured, say so.
```
### P5.1 Hardening
```
Day 5 / P1. Run the full manual E2E on production with my iPhone group chat following docs/05 §2 scenes; I will report
what I see. Fix only blockers. Run evals again (target ≥ 90%). Check Lighthouse mobile on /g/<demo> and fix the top issues.
```
### P5.2 README + hackathon.md
```
Day 5 / P2. Write README.md for judges: problem, 1-line pitch, demo video placeholder, mermaid architecture (docs/01),
"Partner usage" table with the EXACT file paths where each partner SDK is called, how to run locally, env var names,
privacy notes, roadmap (Supermemory, WorkOS, Composio, Revyl, trip mode). Then run the Build Break skill "start/update"
and "check"; show me hackathon.md and the ready/missing table. Run gitleaks; confirm no secrets.
```
### P5.3 Submission text
```
Day 5 / P3. Give me: (a) a 90-second voice-over script matching docs/05 §2, (a2) a 27-second cut list for the landing
hero video (5 shots max: voice note → item appears, link → price, "who owes who" → settle-up, Santa drawn, Wrapped card)
with on-screen captions, then wire the exported file into the landing page with a poster image, (b) submission form text (name, one-liner,
description ≤ 150 words, partner list), (c) an X post tagging @convex_dev and the partners we actually use.
```
**Do yourself:** record video (phone + board split screen), upload, submit on buildbreak.sh **by Sunday 20:00 ICT target, hard stop Monday 14:59 ICT**, tag `v0.1-weekN`.

---

## Following weeks (one prompt each week after the new prize unlocks — Tuesday 00:00 ICT)
```
New Build Break week. This week's prize is: <paste from buildbreak.sh>. Our current partner stack: <from hackathon.md>.
Has GroupElf already won a weekly prize? <yes/no>. (Rule: a weekly winner can't win another weekly prize with the same
app, but can still win the Grand Prize.)
If NO: propose the 1–2 features from docs/00 §4–5 and docs/08 §4 (Supermemory facts + allergy warnings, gift ideas,
WorkOS admin, Hedra talking-elf Santa reveal, "@elf call grandma" via Photon voice (docs/03 §9d), Composio Calendar,
Revyl tests, trip mode) that best fit this prize and can ship in 5 days.
If YES: propose Grand-Prize polish for GroupElf only (reliability, UX, demo), and tell me whether a small second app
aimed at this week's prize partners is worth it.
Give a day plan, then implement day by day with the same rules. Update docs and hackathon.md as you go.
```
