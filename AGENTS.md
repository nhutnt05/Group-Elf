# AGENTS.md — rules for AI coding assistants (GroupElf)

> Copy this file as `CLAUDE.md` too. Every AI session must follow it.

## Read first
1. `docs/00_OVERVIEW.md` — what we build, scope (MUST/SHOULD/COULD/OUT).
2. `docs/01_ARCHITECTURE.md` — components, message lifecycle, **Day-1 gates G1–G5**.
3. The spec for the area you touch: `02` Convex backend, `03` agent + partners, `04` web board.
4. `docs/07_DAY1_RESULTS.md` — verified facts about partner APIs (update it whenever you verify something).
5. `docs/06_RESOURCES.md` — official docs. **Fetch the doc page before writing any partner SDK call; never guess method names, env var names or versions.**

If spec and code disagree, **stop and say so**. If you change behaviour, update the spec in the same commit.

## Project facts
- Product: **GroupElf**. Event: **Build Break** (Convex). Backend: **Convex** (TypeScript). Web: Vite + React + Tailwind.
- Partners in code: Photon (`spectrum-ts`), Mastra (`@mastra/core`), AssemblyAI (`assemblyai`), Firecrawl (`@mendable/firecrawl-js`), Sentry; later Supermemory, WorkOS, Composio.
- Node 20+. Package manager: npm.

## Hard rules
- **Money is integer minor units.** Parse with `convex/lib/money.ts` only. The LLM passes amount **text**; it never produces or recalculates numbers. Replies quote numbers formatted by code.
- **Privacy:** raw Photon sender ids, phone numbers and emails are never stored (only `senderHash`); `senderHash` and `dmSpaceId` never leave internal functions; `@elf stop / forget me` handled in code before the agent; quiet hours for proactive messages; public queries return display names only. Santa assignments only via `santa.reveal(revealToken)`.
- **Idempotency:** ingest keyed by `photonMessageId`; outbox keyed by `dedupeKey`.
- **Group etiquette:** the bot stays silent in group chats unless addressed, voice note, link, or clear actionable intent.
- Convex: validators on all args/returns; internal functions for agent/webhook paths; indexes instead of `.filter()`; no `ctx.db` in actions.
- Webhooks: verify Photon signatures (raw body, timestamp, HMAC, constant-time).
- No secrets in git. Secrets via `npx convex env set`. Provide `.env.example` with names only.
- Label simulated data in the UI ("simulated price drop").
- Don't add dependencies without saying why. Partner SDKs must be **used in real code paths** (judges verify by reading the repo).

## Workflow
- Small commits, Conventional Commits (`feat(agent): add addExpense tool`).
- `npm run typecheck && npm test` must pass before commit.
- After each task print: files changed, how to run/verify, open questions.
- After each work session run the Build Break skill (`/buildbreak`) to update `hackathon.md`. Never commit, push, deploy or submit unless the human asks.

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

<!-- prettier-ignore -->
If your user has no Convex account, `npx convex dev` runs a backend on this
machine only. To put the app online without an account, follow
`node_modules/convex/docs/auth.md`.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->
