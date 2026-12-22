# 01 — Architecture

## 1. Diagram
```mermaid
flowchart LR
  subgraph Chat["iMessage group chat"]
    U[Family / friends]
  end
  U <--> P[Photon / spectrum-ts]
  P -- webhook --> H[Convex httpAction /photon/webhook]
  P -. fallback: for-await loop .-> B[bridge worker (Node)]
  B --> H2[Convex mutation ingest]
  H --> I[mutation messages.ingest\n(idempotent)]
  H2 --> I
  I -- scheduler.runAfter(0) --> A[action agent.process\n"use node"]
  A --> AAI[AssemblyAI\ntranscribe audio]
  A --> M[Mastra Agent\nintent + tool calls]
  M --> T[Convex internal mutations\nwishlist / expenses / events / santa]
  M --> SM[Supermemory\nfacts per person]
  A --> FC[Firecrawl\nscrape link]
  A --> R[reply via Photon send]
  C[Convex cron: priceWatch every 6h] --> FC
  C --> R
  T --> DB[(Convex DB)]
  DB -- reactive queries --> W[Web board\nVite + React]
  W --> WO[WorkOS AuthKit\n(admin)]
  W --> S[Sentry]
  A --> S
```

## 2. Components
| Component | Tech | Responsibility |
|---|---|---|
| `convex/` | Convex functions + schema | Source of truth, webhook, scheduling, crons, real-time queries |
| `convex/agent/` | `"use node"` actions + Mastra | Understand messages, call tools, compose replies |
| `convex/lib/` | Pure TS | Money parsing, split, settle-up, derangement, price-drop rule (no I/O, fully unit-tested) |
| `bridge/` | Node script (fallback only; not needed per Day-1 results, docs/07) | If Photon webhooks can't reach Convex or `spectrum-ts` can't run in Convex: runs `for await (const [space, msg] of app.messages)` and forwards to Convex; also performs `space.send` for outbound replies queued in Convex |
| `web/` | Vite + React + Tailwind + `convex/react` | Board UI, share-link access, admin with WorkOS |

## 3. Message lifecycle
1. Photon delivers inbound message → `POST /photon/webhook` (Convex `httpAction`). Verify the signature ourselves with the **raw body** (`convex/lib/spectrumSignature.ts`: HMAC-SHA256 of `v0:{ts}:{body}`, ≤ 5 min, constant-time compare). Reject → 400/401. Do **not** use `app.webhook(req, handler)`: its handler runs after the response, when Convex has already stopped the isolate (docs/07 §2). Ingest **before** returning 200. Payloads carry metadata only (no bytes); unwrap `content.type === "reply"` first.
2. `internal.messages.ingest` — upsert group (by Photon space id) and member (by `senderHash` = HMAC of the Photon sender id; the raw id is never stored), insert message with `status: "queued"`. If `photonMessageId` already exists → return (idempotent).
3. `ctx.scheduler.runAfter(0, internal.agent.process, { messageId })`.
4. `agent.process`:
   - audio → download → AssemblyAI → store `transcript`.
   - link(s) → Firecrawl scrape (cached per URL 6 h).
   - Should we respond? Rules: DM → always (DMs are answered by `dm.ingest`, not the agent). Group → only if mentions `elf`/`@elf`, is a voice note, contains a link, or it's an actionable intent with confidence ≥ 0.7. Otherwise mark `ignored` (no reply, no spam). The intent score is a keyword heuristic in `convex/lib/respond.ts` (EN/VI: amount + paid, wish + gift/amount, event + time, balances, claims) — no model call for chatter.
   - Mastra agent runs with tools (see 03). Tools call internal mutations.
   - Reply text ≤ 280 chars via Photon. Store `agentRuns` audit row.
5. Board updates instantly via reactive queries.

## 4. Outbound sending
`outbox` table (full shape in docs/02 §1): `{ target (group space id, or a sealed DM space id), text, kind reply|proactive|system, status, attempts, dedupeKey, sendAfter }`. A single `"use node"` action, `internal.outboxSend.send`, sends via `spectrum-ts` (`imessage(app).space.get(spaceId)` → `space.send`, gRPC; needs `convex.json` `node.externalPackages` for the gRPC peers, docs/07 §2) and marks sent; retries with backoff (max 3). Using an outbox lets both paths (Convex-native send or bridge worker) share the same logic and avoids double sends.

## 5. Day-1 verification gates (do before writing features)
| Gate | Question | If NO |
|---|---|---|
| G1 | Can a Photon project receive iMessages from a group chat and deliver webhooks to a public URL? | Use bridge worker with `for await` loop |
| G2 | Does `spectrum-ts` (or Photon REST) send messages from a Convex `"use node"` action? | Bridge worker drains `outbox` |
| G3 | Do voice notes arrive as an attachment with a downloadable URL/bytes? | Accept voice-note transcripts only from DMs, or ship text-only and pitch voice as roadmap |
| G4 | Does `@mastra/core` Agent bundle in a Convex node action? | Run Mastra agent in bridge worker; keep tools calling Convex via `ConvexHttpClient` + internal key |
| G5 | Can a DM (1:1 space) be opened to a group member for Secret Santa? | Day-1 decision: **inbound-first** either way. Group gets "DM me `santa`"; the member DMs the line; we match `senderHash` and answer in that DM. Never post personal reveal links in the group (anyone could open them) |

Results: `docs/07_DAY1_RESULTS.md` (2026-12-19: all five pass on docs/local checks; live iMessage tests pending). Decision: inbound, outbound and agent are all Convex-native; bridge only if a live test fails.

## 6. Repository layout
```
groupelf/
  AGENTS.md  CLAUDE.md (copy)  README.md  hackathon.md
  convex/
    schema.ts  convex.config.ts  http.ts  crons.ts
    messages.ts  groups.ts  wishlist.ts  expenses.ts  events.ts  santa.ts
    priceWatch.ts  outbox.ts  board.ts  admin.ts  demo.ts
    agent/process.ts  agent/mastra.ts  agent/tools.ts  agent/prompts.ts
    adapters/photon.ts  adapters/assemblyai.ts  adapters/firecrawl.ts
    adapters/supermemory.ts  adapters/composio.ts
    lib/money.ts  lib/settle.ts  lib/santa.ts  lib/priceRule.ts  lib/text.ts
  tests/  (vitest + convex-test; kept out of convex/)
  scripts/eval/  (agent eval, run locally)
  bridge/  (only if gates G1/G2/G4 fail)
  web/  src/{routes,components,lib}
  docs/
  .env.example
```

## 7. Environment variables (names only — set values with `npx convex env set`)
| Name | Where | Used by |
|---|---|---|
| `SPECTRUM_PROJECT_ID`, `SPECTRUM_PROJECT_SECRET`, `SPECTRUM_WEBHOOK_SECRET` | Convex (+bridge) | Photon |
| `ASSEMBLYAI_API_KEY` | Convex | AssemblyAI |
| `FIRECRAWL_API_KEY` | Convex | Firecrawl |
| `OPENAI_API_KEY` (or other provider key) | Convex | Mastra model |
| `SUPERMEMORY_API_KEY` | Convex | Supermemory |
| `COMPOSIO_API_KEY` | Convex | Composio |
| `ANCHORBROWSER_API_KEY` | Convex | Anchor Browser (price-check fallback) |
| Treg API key (exact name per treg.to/docs) | Convex | Treg ("Family Wrapped" card) |
| `SENDER_HASH_SECRET` | Convex | HMAC of Photon sender ids (privacy) |
| Hedra API key (exact name per Hedra docs) | Convex | Hedra (Santa reveal video) |
| `WORKOS_CLIENT_ID` / `VITE_WORKOS_CLIENT_ID` | Convex auth config / web | WorkOS |
| `SENTRY_DSN` / `VITE_SENTRY_DSN` | Convex / web | Sentry |
| `VITE_CONVEX_URL` | web | Convex client |

## 8. ADRs (short)
- **ADR-1 Vite + React, not Next.js** — the board is a pure client of Convex; no SSR needed; deploys anywhere (Vercel or Convex static hosting).
- **ADR-2 Deterministic core, LLM at the edge** — LLM extracts *intent + raw strings*; code parses amounts, computes splits, balances and Santa draws. Makes demo reproducible and judges trust it.
- **ADR-3 Outbox for sends** — one place for retries and dedupe; works with either sending path.
- **ADR-4 Share-link read access for MVP, WorkOS for admin** — family members shouldn't need accounts to view; only admin actions need auth.
