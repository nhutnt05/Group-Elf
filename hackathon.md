# Hackathon log

- **Project:** GroupElf
- **Event:** Build Break
- **What it does:** A holiday assistant for family iMessage group chats that turns messages, links and voice notes into a live shared board of wishlists, price drops, Secret Santa, shared expenses and events, with a public "Try it now" web chat for people without an iPhone. Measured (docs/validation.md): the agent picked the right action for 44/44 English and Vietnamese test messages with 0 invented amounts; settle-up passed on 10,000/10,000 random families with 0 cents lost and needs 45% fewer payments; text replies p50 2.8 s on dev.
- **Live app:** https://group-elf.vercel.app
- **Repo:** https://github.com/nhutnt05/Group-Elf
- **Frontend:** Vercel (static Vite build)
- **Convex deployment:** production (adventurous-platypus-895)
- **Components:** @convex-dev/rate-limiter
- **Partner stack:** convex, firecrawl, treg, photon, mastra, assemblyai, supermemory, sentry, anchorbrowser
- **Convex features:** schema, tables, indexes, queries, mutations, actions, HTTP actions, crons, scheduled functions, file storage, realtime queries, registered component
- **Auth:** none
- **AI models:** mastra/anthropic/claude-haiku-5.5 (agent, through the Mastra gateway; claude-opus-5.5 before 2026-12-20; `anthropic/…` models can also run direct or through an Anthropic-format relay), assemblyai-stt-3-7 (voice notes), replicate.image-gen.flux-schnell (Wrapped card, through Treg)
- **Started:** 2026-12-19T04:39:47Z
- **Last updated:** 2026-12-22T04:55:44Z

## Partner evidence

- **Convex:** backend, schema, webhook, scheduler, crons, live board queries, rate-limiter component (`convex/schema.ts`, `convex/http.ts`, `convex/crons.ts`, `convex/convex.config.ts`, `src/pages/BoardPage.tsx`)
- **Firecrawl:** reads product pages and shop search pages for real prices, price watch and gift ideas (`convex/adapters/firecrawl.ts`, `convex/priceWatchRun.ts`, `convex/agent/process.ts`)
- **Treg:** generates the "Family Wrapped" card image with `flux-schnell` (`convex/lib/treg.ts`, `convex/adapters/treg.ts`, `convex/wrappedRun.ts`)
- **Photon:** receives iMessage group and DM webhooks, sends replies and shows "typing…" while the agent works, with `spectrum-ts` (`convex/webhooks/photon.ts`, `convex/adapters/photon.ts`, `convex/outboxSend.ts`)
- **Mastra:** the agent that turns a chat message into one tool call, registered on a `Mastra` instance (`convex/agent/mastra.ts`, `convex/agent/process.ts`)
- **AssemblyAI:** transcribes voice notes from iMessage and the web chat (`convex/adapters/assemblyai.ts`)
- **Supermemory:** remembers facts per family member (sizes, allergies, likes) for wish heads-ups and gift ideas; "forget me" deletes the member's namespace. Wired in, off until `SUPERMEMORY_API_KEY` is set; local facts are used until then (`convex/adapters/supermemory.ts`, `convex/memories.ts`, `convex/agent/process.ts`)
- **Sentry:** error capture in Node actions and the web app, ids only (`convex/adapters/sentry.ts`, `src/instrument.ts`)
- **Anchor Browser:** fallback page reader when Firecrawl can't price a page (`convex/adapters/anchor.ts`)

## Log

### 2026-12-19 - 1519ae9
Replaced the starter chat with the GroupElf project structure and Day 1 spikes
that check iMessage delivery through Photon, sending from a Convex Node action,
and a Mastra agent inside Convex. Added coverage reporting
(`convex/spikes/`, `convex/adapters/photon.ts`).

### 2026-12-19 - 0f3d6e1
Messages from a group chat now reach the agent: signed Photon webhook, idempotent
ingest with hashed sender ids, "@elf stop / forget me" handled in code, and the
first tools (wishlist add and claim, expenses with integer money and settle-up).
Convex features: HTTP actions, mutations, scheduled functions
(`convex/http.ts`, `convex/messages.ts`, `convex/wishlist.ts`, `convex/lib/money.ts`).

### 2026-12-19 - 9db7663
Voice notes are transcribed with AssemblyAI before the agent runs. Product links
are read with Firecrawl (Anchor Browser as fallback), start a price watch, and a
6-hour cron posts price drops outside quiet hours. Convex features: actions,
crons, file storage (`convex/adapters/assemblyai.ts`,
`convex/adapters/firecrawl.ts`, `convex/adapters/anchor.ts`, `convex/crons.ts`).

### 2026-12-19 - 058aace
Live web board at `/g/:shareToken` with wishlists, money, events and activity,
a Santa reveal page, and a demo family. Secret Santa draws in code and each
person asks for their result in a private chat. Added Sentry and Vercel config
(`src/pages/BoardPage.tsx`, `convex/board.ts`, `convex/santa.ts`, `vercel.json`).

### 2026-12-20 - 8aeda33
"Try it now" web chat on the landing page runs the same pipeline as iMessage,
with rate limits from the `@convex-dev/rate-limiter` component. "@elf wrap it up"
makes a Family Wrapped card with Treg. Gift ideas read shop pages for real
prices within budget and skip known allergies; "@elf add 2" puts one on the
wishlist (`convex/webChat.ts`, `convex/rateLimits.ts`, `convex/wrapped.ts`, `convex/gifts.ts`).

### 2026-12-20 - b25052e
Switched the product to English for the global submission: an English demo
family in USD, English landing copy, and notices in the group's language. Gift
ideas for USD read eBay search pages. Settle-up was checked on 10,000 random
groups with 0 cents lost (`convex/lib/notices.ts`, `convex/demo.ts`,
`scripts/settle-proof.ts`, `docs/validation.md`).

### 2026-12-20 - 0273b03, c7f52d2
When the model call fails, the chat now gets a short note in the group's language
instead of silence ("saved" if a tool already wrote something). The live agent moved
to Claude Haiku 5.5 and reads its model in a mutation. New read-only `getWishlist`
tool that never reveals claims, and expense replies now name who shares the cost.
The eval scores failed model calls as wrong; the proof pack records 38/38 right
actions, text p50 2.8 s and voice p50 5.8 s on dev (`convex/agent/process.ts`,
`convex/agent/data.ts`, `convex/wishlist.ts`, `convex/expenses.ts`,
`convex/lib/notices.ts`, `scripts/eval/evals.ts`, `docs/validation.md`,
`docs/proof/run-trace.json`).

### 2026-12-20 - 1478c3b
The agent can call `anthropic/…` models directly or through an Anthropic-format
relay: `ANTHROPIC_BASE_URL` is declared and read by Mastra itself, so no agent
code changed (`convex/convex.config.ts`, `.env.example`,
`docs/03_AGENT_AND_PARTNERS_SPEC.md`).

### 2026-12-20 - working tree
README for judges: the problem, measured numbers, an as-built architecture
diagram, a partner table with the exact files where each SDK is called, local
setup, env var names, privacy rules and the roadmap (`README.md`).

### 2026-12-20 - production deploy
GroupElf is live at https://group-elf.vercel.app on the Convex production
deployment, with the agent on Claude Haiku 5.5 through the Mastra gateway.
Checked on production: the demo board loads, "@elf what's on Mom's wishlist?"
answered from the real list in 3.9 s, and an expense reply named the 4 people
sharing it.

### 2026-12-20 - working tree
Light, festive redesign so judges can try the real product: the landing page
puts a live family chat next to the live demo board (type or hold the mic, no
iPhone or signup), plays a narrated 54 s screen recording of the real app inline, and
the board, Santa page and chat share the new warm theme (`src/pages/Landing.tsx`,
`src/components/WatchDemo.tsx`, `src/board/`, `src/try/TryChat.tsx`,
`tailwind.config.js`, `public/demo/`). The recording surfaced an agent reply
that re-asked about an already-saved budget; the prompt now treats recent
messages as context only (`convex/agent/prompts.ts`), and the re-recorded voice
note reply just confirms the 4-way split.

### 2026-12-20 - working tree
Landing page for real users: a "What it does" section lists the six things the
elf handles (wishlists, shared costs, voice notes, gift ideas, Secret Santa,
plans) with an example message each; tapping one puts it in the live chat
(`src/pages/Landing.tsx`, `src/try/tryEvent.ts`). The demo video now has a
voice-over and plays with sound (`public/demo/`, `src/components/WatchDemo.tsx`).

### 2026-12-22 - b60ff4c, 10d3346
Made the partner code visible to the judges: tests moved to `tests/`, the agent
eval runs as a local script, partner adapters live in `convex/adapters/`, and the
agent is registered on a `Mastra` instance. Full 40-case eval on Claude Haiku 5.5:
40/40 right tool, 0 invented amounts; the numbers are now in the pitch
(`convex/agent/mastra.ts`, `scripts/eval/evals.ts`, `docs/validation.md`).

### 2026-12-22 - c8ca30f
Supermemory: "@elf remember Mom is allergic to wool" and "what size does Dad
wear?" (`rememberFact`, `recallFacts`), one namespace per member, heads-ups written
by code when a new wish clashes with an allergy or size, gift ideas use the
recalled facts, and "forget me" deletes the namespace. A consent message and
numbers-only counts for a family pilot. Eval now 44 cases: 44/44 right tool
(`convex/adapters/supermemory.ts`, `convex/memories.ts`, `convex/lib/facts.ts`,
`convex/pilot.ts`, `scripts/pilot-stats.ts`, `docs/pilot.md`).

### 2026-12-22 - working tree
"@elf …" in an iMessage group shows Photon's typing indicator while the agent
works (best effort, never delays the reply). The privacy and welcome notices now
say that group messages and voice notes are stored. Webhook and gRPC shim moved
out of `convex/adapters/` (`convex/adapters/photon.ts`, `convex/agent/process.ts`,
`convex/lib/notices.ts`, `convex/webhooks/photon.ts`).
