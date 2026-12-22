# GroupElf 🎄

**A holiday elf that lives in your family's iMessage group chat: it turns messages, links and voice notes into one live board of wishlists, price drops, Secret Santa, shared costs and plans.**

**Measured:** right action on **44 / 44** English and Vietnamese test messages with **0** invented amounts · settle-up checked on **10,000 / 10,000** random families, **0 cents lost**, **45% fewer payments** · text reply **2.8 s** p50. [How each was measured →](#measured-numbers)

Built for **Build Break** (Convex). Repo: https://github.com/nhutnt05/Group-Elf

> 🎬 **Demo video (54 s, with voice-over):** [watch on the live site](https://group-elf.vercel.app/demo/groupelf-demo.mp4)
> 🌐 **Live app:** https://group-elf.vercel.app · open **Try it now** (no iPhone, no signup) or the [demo board](https://group-elf.vercel.app/g/demo).

---

## What's new since Week 1

- **Remembers people.** "@elf remember Mom is allergic to wool" or "nhớ giúp bố mặc size L". Adding a wool sweater for Mom then gets a heads-up written by code, not the model. Gift ideas skip what someone is allergic to and lean toward what they like. Facts are kept in GroupElf's database and in **Supermemory** (one namespace per person). "@elf forget me" deletes them in both places. Supermemory is off until its key is set.
- **Typing indicator.** "@elf …" in an iMessage group shows Photon's "typing…" while the agent works.
- **Bigger eval.** 44 English and Vietnamese messages, including the new memory tools: 44 / 44 right action, 0 invented amounts ([docs/validation.md](docs/validation.md)).
- **Honest privacy notice.** The welcome and `@elf privacy` messages now say that the group's messages and voice notes are stored, and that the AI reads recent messages when it answers.
- **Family pilot kit.** A consent message and numbers-only counts ([docs/pilot.md](docs/pilot.md), `scripts/pilot-stats.ts`). _Pilot results: not collected yet._
- **Judge-friendly layout.** Partner adapters in `convex/adapters/`, tests in `tests/`, and the agent registered on a `Mastra` instance.

## The problem

In December the family group chat turns into chaos:

- Wishlists get lost in 400 messages.
- Nobody knows who already bought what.
- "Who paid for the turkey?" never gets answered.
- Secret Santa needs yet another app.
- The price drop on Mom's scarf is gone before anyone sees it.

People already live in the group chat, and they won't install another app.

GroupElf joins the chat instead. Say `@elf …` in plain English or Vietnamese, send a product link or a voice note, and the board updates for everyone in real time. The person a gift is for never sees that it was claimed.

### What it does

| You write in the chat | GroupElf |
|---|---|
| `@elf mom wants a red wool scarf, around $60` | Adds it to Mom's wishlist; the board updates live |
| a product link | Reads the real price (Firecrawl) and watches it every 6 h; posts when it drops |
| `@elf I'll get Emma's headphones` | Claims it; the board hides the claim from Emma |
| `@elf I paid $84 for the turkey` | Splits it and keeps a settle-up with the fewest payments |
| 🎤 a voice note | Transcribes it (AssemblyAI) and acts on it like text |
| `@elf secret santa, $30 budget` | Draws pairs so nobody gets themselves; each person gets theirs privately (DM the elf or open a private link) |
| `@elf gift ideas for Emma under $40` | Searches shops for real items in budget, skips known allergies |
| `@elf wrap it up` | Makes a "Family Wrapped" card image (Treg) |
| `@elf stop` / `@elf forget me` | Handled in code before any AI: pauses, or deletes that person |

No iPhone? The landing page has a **Try it now** chat that runs the same pipeline on a demo family.

## Measured numbers

Every number comes from a run you can repeat. How each was measured, and what was **not** measured, is in [docs/validation.md](docs/validation.md).

| What | Result |
|---|---|
| Settle-up property test | **10,000 / 10,000** random families, **0 cents lost**; 45% fewer payments than paying each expense back (50,389 → 27,515) |
| Agent eval (44 messages, EN + VI, Claude Haiku 5.5) | Right action **44 / 44**, right arguments 40 / 44, **0** invented amounts, 0 model errors |
| Reply latency, web channel on dev (p50, n=10) | text **2.8 s**, voice note **5.8 s** (Photon delivery time not included) |
| Tests | 391 unit/integration tests (`npm test`) |

## Architecture

The diagram below shows what is built today. The full design, including planned parts, is in [docs/01_ARCHITECTURE.md](docs/01_ARCHITECTURE.md). An SVG version is at [docs/diagrams/architecture.svg](docs/diagrams/architecture.svg).

```mermaid
flowchart LR
  subgraph Chat["iMessage group chat"]
    U[Family / friends]
  end
  WEB[Try it now<br/>web chat] --> WC[mutation webChat.send<br/>rate-limited]
  U <--> P[Photon<br/>spectrum-ts]
  P -- signed webhook --> H[httpAction<br/>/photon/webhook]
  H --> I[mutation messages.ingest<br/>idempotent, senderHash only]
  WC --> I
  I -- "stop / forget me" --> CODE[handled in code,<br/>no AI]
  I -- scheduler.runAfter 0 --> A[action agent.process<br/>use node]
  A --> AAI[AssemblyAI<br/>voice to text]
  A --> M[Mastra Agent<br/>one tool call]
  M --> T[internal mutations<br/>wishlist / expenses / events / santa]
  A --> FC[Firecrawl<br/>prices, shop search]
  FC -. fallback .-> AB[Anchor Browser]
  A --> O[(outbox)]
  O --> S[action outboxSend<br/>Photon send]
  S --> P
  CR1[cron: price watch 6 h] --> FC
  CR2[cron: outbox retry 1 min] --> S
  WR[Wrapped] --> TR[Treg<br/>flux-schnell image]
  T --> DB[(Convex DB)]
  DB -- reactive queries --> B[Web board<br/>Vite + React]
  A --> SE[Sentry]
  B --> SE
```

**How a message flows:**
1. Photon posts a signed webhook. We verify the HMAC ourselves on the raw body.
2. `messages.ingest` stores the message once, keyed by Photon's message id, and schedules the agent.
3. The agent transcribes voice if needed, then the Mastra agent picks **one** tool.
4. The tool runs as a Convex internal mutation. Money is parsed by code, never by the model.
5. The reply goes through an idempotent outbox to Photon.
6. The board is a set of reactive Convex queries, so every open browser updates at once.

## Partner usage

These are the exact files where each partner's SDK or API is called. Judges can open them directly.

| Partner | What it does in GroupElf | Where the SDK / API is called | Called from |
|---|---|---|---|
| **Convex** | Database, webhook, scheduler, crons, file storage, live queries, `@convex-dev/rate-limiter` component | [convex/schema.ts](convex/schema.ts), [convex/http.ts](convex/http.ts), [convex/crons.ts](convex/crons.ts), [convex/convex.config.ts](convex/convex.config.ts), [convex/rateLimits.ts](convex/rateLimits.ts) | Everything; board reads in [src/pages/BoardPage.tsx](src/pages/BoardPage.tsx) |
| **Photon** (`spectrum-ts`) | Receive iMessage group + DM messages; send replies; download voice-note attachments | [convex/adapters/photon.ts](convex/adapters/photon.ts) (`new Spectrum`, `sendText`, `readAttachment`); webhook in [convex/webhooks/photon.ts](convex/webhooks/photon.ts) + [convex/lib/spectrumSignature.ts](convex/lib/spectrumSignature.ts) | [convex/outboxSend.ts](convex/outboxSend.ts), [convex/adapters/assemblyai.ts](convex/adapters/assemblyai.ts), [convex/http.ts](convex/http.ts) |
| **Mastra** (`@mastra/core`) | The agent: one message in, one typed tool call out | [convex/agent/mastra.ts](convex/agent/mastra.ts) (`Agent`, `createTool`) | [convex/agent/process.ts](convex/agent/process.ts), [convex/agent/evals.ts](convex/agent/evals.ts) |
| **AssemblyAI** (`assemblyai`) | Voice notes (iMessage + web chat) to text | [convex/adapters/assemblyai.ts](convex/adapters/assemblyai.ts) (`new AssemblyAI`, `transcribeVoiceNote`, `transcribeStoredAudio`) | [convex/agent/process.ts](convex/agent/process.ts) |
| **Firecrawl** (`@mendable/firecrawl-js`) | Real product prices, the 6-hourly price watch, shop search for gift ideas | [convex/adapters/firecrawl.ts](convex/adapters/firecrawl.ts) (`scrapeProduct`, `scrapeListing`, `searchShops`) | [convex/agent/process.ts](convex/agent/process.ts), [convex/priceWatchRun.ts](convex/priceWatchRun.ts) |
| **Anchor Browser** (`anchorbrowser`) | Fallback page reader when Firecrawl can't find a price | [convex/adapters/anchor.ts](convex/adapters/anchor.ts) (`scrapeProductWithBrowser`, `scrapeListingWithBrowser`) | [convex/agent/process.ts](convex/agent/process.ts), [convex/priceWatchRun.ts](convex/priceWatchRun.ts) |
| **Treg** (HTTP API) | "Family Wrapped" card image with `flux-schnell` | [convex/adapters/treg.ts](convex/adapters/treg.ts) (`generateWrappedImage`), request shape in [convex/lib/treg.ts](convex/lib/treg.ts) | [convex/wrappedRun.ts](convex/wrappedRun.ts) |
| **Sentry** (`@sentry/node`, `@sentry/react`) | Error capture in Node actions and the web app; ids only, no message text | [convex/adapters/sentry.ts](convex/adapters/sentry.ts) (`captureError`), [src/instrument.ts](src/instrument.ts), [src/main.tsx](src/main.tsx) | [convex/agent/process.ts](convex/agent/process.ts), [convex/outboxSend.ts](convex/outboxSend.ts), [convex/priceWatchRun.ts](convex/priceWatchRun.ts), [convex/wrappedRun.ts](convex/wrappedRun.ts) |
| **Supermemory** (`supermemory`) | Facts about each person (sizes, allergies, likes): "@elf remember…", allergy/size heads-ups on new wishes, better gift ideas; "forget me" deletes them | [convex/adapters/supermemory.ts](convex/adapters/supermemory.ts) (`add`, `search`, `namespaces.delete`), [convex/memories.ts](convex/memories.ts), [convex/lib/facts.ts](convex/lib/facts.ts) |

Sentry and Anchor Browser are optional: they turn on only when their key is set.

## Run it locally

Requirements: Node 20+, npm, a free Convex account.

```bash
npm install
npx convex dev          # creates a dev deployment and writes VITE_CONVEX_URL to .env.local
```

In a second terminal, set the server-side keys (names only below, values from each partner's dashboard):

```bash
npx convex env set SENDER_HASH_SECRET <random 32+ chars>
npx convex env set AGENT_MODEL mastra/anthropic/claude-haiku-5.5
npx convex env set MASTRA_GATEWAY_API_KEY <key>
npx convex env set FIRECRAWL_API_KEY <key>
npx convex env set ASSEMBLYAI_API_KEY <key>
# …the rest from the table below as needed
```

Then:

```bash
npx convex run demo:reset   # seeds the "Carter Family" demo group
npm run dev                 # Convex + Vite; opens the landing page
```

Open the landing page and use **Try it now** with the demo family. Check the build with:

```bash
npm run typecheck && npm test   # type check + 394 tests (tests/)
npm run eval                    # 40-message agent eval with your dev deployment's model + keys (uses your model budget)
npm run eval -- --only vi       # a subset; --model provider/model to compare
npx vite-node scripts/settle-proof.ts 10000 20261220   # 10,000-case settle-up proof
```

Connecting a real iMessage group needs a Photon project. Point its webhook at `https://<your-deployment>.convex.site/photon/webhook` and set the three `SPECTRUM_*` variables.

### Environment variables

All names are in [.env.example](.env.example). Values never go in git: server keys are set with `npx convex env set`, and web keys go in `.env.local`.

| Name | Where | Needed for |
|---|---|---|
| `VITE_CONVEX_URL` | web | written by `npx convex dev` |
| `VITE_SENTRY_DSN` | web | optional: Sentry in the browser |
| `SPECTRUM_PROJECT_ID`, `SPECTRUM_PROJECT_SECRET`, `SPECTRUM_WEBHOOK_SECRET` | Convex | Photon: real iMessage |
| `SENDER_HASH_SECRET` | Convex | hashing sender ids and sealing DM space ids |
| `PUBLIC_APP_URL` | Convex | board links in chat replies |
| `AGENT_MODEL` | Convex | Mastra model id, e.g. `mastra/anthropic/claude-haiku-5.5` |
| `MASTRA_GATEWAY_API_KEY` | Convex | models through the Mastra gateway |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_BASE_URL` | Convex | optional: `anthropic/…` models directly, or through an Anthropic-format relay |
| `ASSEMBLYAI_API_KEY` | Convex | voice notes |
| `FIRECRAWL_API_KEY` | Convex | prices and gift ideas |
| `ANCHORBROWSER_API_KEY` | Convex | optional price fallback |
| `TREG_TOKEN` | Convex | Family Wrapped image |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | Convex | optional error capture |

## Privacy

A family chat is private, so these rules are enforced in code and covered by tests:

- **No raw identities stored.** Photon sender ids, phone numbers and emails are never written to the database. Members are keyed by `senderHash`, an HMAC with a server secret. DM space ids are sealed. Neither value ever leaves internal functions.
- **Public queries return display names only.** The board link shows names and items, nothing else.
- **Surprises stay secret.** A claimed gift is hidden from the person it's for, on the board and in the agent's replies. Secret Santa pairs are only shown through each person's own private reveal link.
- **`@elf stop` and `@elf forget me` are handled in code before any AI runs.** "Forget me" deletes what the group stored about that person: their wishlist, facts (also their Supermemory namespace), gift ideas and message text.
- **Quiet hours.** Proactive messages, such as price drops, wait until morning in the group's time zone.
- **Money is never AI math.** The model passes the amount as text; `convex/lib/money.ts` parses it into integer cents, and code formats every number in a reply.
- **Error reports stay lean.** Sentry gets ids as tags, never chat text; errors that could hold user data are sent as their type only.
- **Simulated data is labeled.** The demo family and its price history are marked as simulated in the UI.

## Roadmap

- **WorkOS AuthKit:** admin sign-in for the board (rename group, change currency, remove items).
- **Composio:** sync events to Google Calendar and send reminder emails.
- **Revyl:** AI-driven mobile and web tests of the board in CI.
- **Trip mode:** after the holidays, the same chat elf plans group trips: shared costs, bookings and a packing list.

## Docs

- [docs/00_OVERVIEW.md](docs/00_OVERVIEW.md): scope and the plan
- [docs/01_ARCHITECTURE.md](docs/01_ARCHITECTURE.md): components and message lifecycle
- [docs/02_CONVEX_BACKEND_SPEC.md](docs/02_CONVEX_BACKEND_SPEC.md), [docs/03_AGENT_AND_PARTNERS_SPEC.md](docs/03_AGENT_AND_PARTNERS_SPEC.md), [docs/04_FRONTEND_SPEC.md](docs/04_FRONTEND_SPEC.md): specs
- [docs/validation.md](docs/validation.md): how every number was measured
- [docs/qa.md](docs/qa.md): judge Q&A
- [hackathon.md](hackathon.md): the build log
