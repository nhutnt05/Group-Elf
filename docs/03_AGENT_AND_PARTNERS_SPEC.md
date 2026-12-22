# 03 — Agent & Partner Integrations Spec

> Rule: **look up every SDK call in the official docs (06_RESOURCES.md) before writing it.** Package names below are the known signals from the Build Break partner list; exact method names must be verified against current docs.

## 1. Agent (Mastra) — `convex/agent/`
### 1.1 Shape
- `mastra.ts` (`"use node"`): one `Agent` from `@mastra/core` named `GroupElf`, model from env **`AGENT_MODEL`** (through Mastra Gateway: `mastra/<provider>/<model>` with `MASTRA_GATEWAY_API_KEY`, e.g. `mastra/anthropic/claude-haiku-5.5`, the dev model since Day 5 (Opus 5.5 needs more gateway budget per call); Gateway ids use dots; or direct: `anthropic/claude-haiku-5-5` (dashes) with `ANTHROPIC_API_KEY`, plus optional `ANTHROPIC_BASE_URL` for an Anthropic-format relay such as `https://api.llmsrelay.com/v1` (Mastra reads `<PROVIDER>_BASE_URL` itself); no default, a run fails with a logged error until it is set. `AGENT_MODEL` is read in `agent.data.begin` (default runtime) and handed to the Node action, because Node actions on dev kept a stale value after `npx convex env set`), system prompt from `prompts.ts`, tools built from `toolSpecs.ts` (Zod contracts shared with tests and evals). `maxSteps: 4`.
- `process.ts` (`"use node"` internal action `run`): `data.begin` (queued → processing, builds context; paused group → `ignored`) → should-respond rules (`lib/respond.ts`) → agent → `agentRuns.insert` → `data.finish` (status + reply via outbox, dedupe `reply:<messageId>`; dropped if the group was paused meanwhile). Silent when the model calls only `none`; a follow-up question without a tool call is sent. Voice notes without a transcript are `ignored` until P3.1.
- Tools call internal mutations `wishlist.add`, `wishlist.claim`, `expenses.add`, `expenses.undoLast`, `events.add` and the query `expenses.balancesForAgent`; each returns `{ok, message}` where `message` carries numbers/dates already formatted by code.
- If Mastra cannot bundle in Convex (gate G4), the same files run inside `bridge/` and tools call Convex via `ConvexHttpClient` with a server-only secret checked by an `internal`-wrapping HTTP endpoint.

### 1.2 Context given to the model
```
Group: {name}, currency {currency}, locale {locale}
Members: [{id, displayName, aliases}]
Speaker: {displayName}
Recent messages (last 8, text/transcripts only)
Known facts about mentioned members (from Supermemory, ≤ 5)
Product page of the first link (if any): "{title}", price {formatted by code}, in stock|out of stock   (or "could not be read")
Message: "{text or transcript}"
```
Recent messages are context only (who "she" or "it" is): they were already handled, and the prompt tells the model never to re-check or re-ask about them (a live run once asked to "resend" a budget that had been saved).

### 1.3 Tools (Zod schemas — the model passes **strings**, code parses numbers)
| Tool | Args | Effect |
|---|---|---|
| `addWishlistItem` | `forMember: string, title: string, notes?: string, budgetText?: string, url?: string` | resolve member by name/alias; `parseAmount(budgetText)`; insert; start price watch if url. A link for a wish already on that member's list (same url, or a title that contains/is contained in it) is attached to it instead of a second wish. Empty `forMember` → ok=false "Who is this for?" |
| `claimItem` | `itemTitle: string, forMember: string` | mark claimed by speaker |
| `getWishlist` | `forMember: string` | **Added Day 5.** Read only: lists that person's wishes (title, notes, budget, last checked price, max 10). Never states claimed/bought, because the person may read the group chat; the board shows claims to everyone else |
| `addExpense` | `amountText: string, description: string, paidBy?: string, splitAmong?: string[]` | parse amount (fail → ask user), default payer = speaker, default split = everyone **in the chat** (people only on the board, e.g. Grandma, are left out). The result names who shares it ("split 4 ways (everyone in the chat: Emma, Leo, Mom, Dad)") and says who is on the board but not in the chat, so the reply doesn't doubt a correct split (Day 5) |
| `getBalances` | — | returns settle-up list (formatted by code) |
| `undoLastExpense` | — | soft-delete speaker's last expense |
| `addEvent` | `title: string, whenText: string, location?: string` | parse date with chrono-node in group timezone; ask if ambiguous. **`whenText` is passed in English** (the model translates the date words, never computes a date): chrono-node's `vi` parser misread common phrases in the Day-2 test ("thứ 7 tuần sau 7 giờ tối" → 7 weeks later). No known day (e.g. "at 7pm") → ask; earlier today → ask |
| `startSecretSanta` | `budgetText?: string, participants?: string[], exclude?: [string,string][], redraw?: boolean` | draw, store; group gets "🎅 Drawn! DM me `santa`"; each member DMs the line and gets their own result + `/santa/<token>` link (inbound-first, 07 §3). On success the model reply is dropped: code sends the announcement |
| `rememberFact` | `aboutMember: string, fact: string` | Supermemory add + local mirror |
| `recallFacts` | `aboutMember: string, topic?: string` | Local facts + Supermemory search (top 5), merged |
| `suggestGifts` | `forMember: string, budgetText?: string, hint?: string` | **Implemented P4.4** (notes below). SHOULD. Recall facts (Supermemory: likes, sizes, allergies) → build 2 search queries → Firecrawl search/scrape (Anchor fallback) on shops → return 3 ideas with **real scraped prices** within budget, each excluding conflicting facts (e.g. no wool if allergic). Model only writes the 1-line "why"; prices come from scraped data. Each idea has an "add to wishlist" reply option ("@elf add 2") |
| `addSuggestedGift` | `ideaNumber: number` | P4.4: "@elf add 2" → idea 2 of the last list (≤ 24 h) goes on the wishlist with its scraped price |
| `wrapItUp` | — | **Implemented P4.3** (see §9c notes). SHOULD. Compute season stats in code → Treg image model → "Family Wrapped" card stored in `wrappedCards`, shown on board, link sent in chat |
| `callMember` | `forMember: string, question?: string` | COULD (Week 3–4). Only for members whose phone the group admin added on the board with consent; see §9d |
| `none` | `reason: string` | no action; agent stays silent in groups |

Commands `@elf stop / start / forget me / privacy` are handled by code before the agent (02 §4.1) and are never tools.

Implementation notes (Day 2 / P2.2):
- **Names** resolve on display name or alias with accents/case ignored; "me/I/tôi/tao/mình/em" = speaker, matched **with** accents ("mẹ" is not "me", "Minh" is not "mình").
- A wish for someone not in the chat ("grandma") creates an **offline member** (`senderHash: "offline:<random>"`, name only). Offline and forgotten members are excluded from the default "split among everyone".
- **Money guard** in code: `amountText`/`budgetText` must appear in the message text (spaces/case ignored), otherwise the tool returns ok=false and the bot asks — the model cannot invent money even if it tries.
- **Claims** write the feed line "A gift was claimed" only, and the prompt tells the model not to name the item in the group.

Implementation notes (Day 4 / P4.4, suggestGifts):
- Facts: local `memories` table merged with what Supermemory recalls (§5). `lib/gifts.ts` reads "likes / thích / mê …" (steer the search) and "allergic to / dị ứng / không thích / ghét …" (exclude) with accent-insensitive whole-word matching.
- Shop search pages first (`SHOP_SEARCH` in `lib/gifts.ts`): USD → eBay (`/sch/i.html?_nkw=<topic> gift&LH_BIN=1&LH_ItemCondition=1000`, new + fixed price; "gift" is not added twice; `&_udhi=<whole dollars>` max price when a budget ≥ $1 is known), VND → Tiki (`/search?q=<topic>`). Each topic's search page is read in one Firecrawl JSON-mode scrape (`scrapeListing`, a list of `{title, price, url}`; links must stay on the shop's host), Anchor `scrapeListingWithBrowser` only when Firecrawl fails, capped at 25 s (`BROWSER_FALLBACK_MS`) so a slow or out-of-credit Anchor can't stall the reply; ideas are interleaved across topics. Why: web search for VN shops gave articles or unscrapeable marketplaces (Shopee, Facebook), and for US gave one odd hit.
- Other currencies — web search: up to 2 queries built **in code** from the `hint` and the likes; Firecrawl `search` (links only, 2 credits per 10 results, `country` VN/US by currency). Each hit (≤ 6) is read with the existing `scrapeProduct` JSON-mode extraction, and up to 2 pages Firecrawl couldn't price go to Anchor. JSON-mode inside `search.scrapeOptions` is not shown in the docs, so it isn't used.
- An idea must have a price parsed by lib/money in the group's currency, ≤ budget, not out of stock, and no avoided word in its name. Up to 3, de-duplicated.
- Code sends the numbered list (prices formatted by code); the model's reply is dropped, so it can't invent a product or price. "@elf add 2" → `addSuggestedGift`.
- Money guard applies to `budgetText`. Evals: en18, en19, vi18, vi19 (38 cases).

### 1.4 Reply rules (prompts.ts)
- Reply in the language of the message (English or Vietnamese).
- ≤ 280 chars, max 1 emoji, confirm what was saved with the key numbers **as formatted by the tool result** (never re-calculated by the model).
- If a required value is missing/ambiguous (who? how much?) ask one short question; do not guess money.
- Never reveal Secret Santa assignments in the group. Never reveal claimed gifts to the recipient.
- Group chat: stay silent unless addressed, voice note, link, or clear actionable intent.
- Model call fails (gateway error, budget, timeout) on a message we would answer: one short code-written note in the group's language (`agentErrorNotice`): "Couldn't do that just now, try again in a minute", or "Saved to the board, but I couldn't finish my reply" when a tool already saved something (so nobody retries into a duplicate). No note when code already replied (Secret Santa draw, gift ideas). Added Day 5.
- After a wishlist add for a member with a conflicting fact (e.g. allergy), add a gentle warning.

### 1.5 Evaluation set (`scripts/eval/evals.json`, run by `npm run eval`)
40 messages (20 EN, 20 VI; was 30, then Santa, Wrapped, gifts and getWishlist cases were added) with expected tool + args. `npm run eval` = `vite-node scripts/eval/evals.ts`, run locally with the dev deployment's `AGENT_MODEL` + provider keys (shell env first, else read in memory from `npx convex env list`; values never printed). `npm run eval -- --model provider/model` compares models, `-- --only vi` runs a subset. Tools are stubs; scored: correct tool, args (loose match), and money strings quoted from the message. E.g.:
- "Mom wants the blue scarf size M under 50 bucks" → `addWishlistItem{forMember:"Mom", title:"blue scarf", notes:"size M", budgetText:"50 bucks"}`
- "Tao trả 1tr2 tiền gà tây" → `addExpense{amountText:"1tr2", description:"gà tây"}`
- "lol that's so funny" (group) → `none`
Target ≥ 90% correct tool, 100% no money invented.

## 2. Photon — `convex/adapters/photon.ts`
- Package `spectrum-ts`. Setup: `Spectrum({ providers: [imessage.config()] })`, credentials `SPECTRUM_PROJECT_ID`, `SPECTRUM_PROJECT_SECRET` (env names per Photon docs).
- Inbound (chosen, docs/07; built Day 2 / P2.1 in `convex/webhooks/photon.ts`): our own `httpAction` + `convex/lib/spectrumSignature.ts` with `SPECTRUM_WEBHOOK_SECRET`, payload mapping in `convex/lib/photonPayload.ts`; parse the JSON wire format (https://photon.codes/docs/webhooks/events.md). Not `app.webhook()` (fire-and-forget handler never runs in Convex).
- Inbound (fallback): bridge `for await (const [space, message] of app.messages)`.
- Map: `space` → group (`photonSpaceId`), `message.sender?.id` → member, `message.content.type` → kind. Detect DM vs group from `space.type` (`"dm" | "group"`). `sender.id` is the E.164 phone number → hash it at once; a DM `space.id` (`any;-;+<E.164>`) also contains the phone, so it is only stored sealed (AES-GCM) as an outbox target. Content mapping: `text`; `reply` → its inner content; `richlink` → text with the url; `voice` / `attachment audio/*` → `audio`; `attachment image/*` → `image`; albums (`group`) → `image` if all items are images; everything else (reactions, typing, polls, …) is acknowledged and ignored.
- Outbound: `convex/outboxSend.ts` (Node action) claims an `outbox` row, opens a sealed DM target, and calls `sendText` in `convex/adapters/photon.ts` (`imessage(app).space.get(id)` → `space.send(text)`; one cached `Spectrum` instance per Node process). Spectrum's gRPC peers are pinned by `convex/shims/grpcPeers.ts` + `convex.json node.externalPackages`.
- Typing indicator (built 2026-12-22): when a group message on the iMessage channel says "@elf", `agent.process` calls `setTyping(spaceId, true)` (`convex/adapters/photon.ts`: `space.startTyping()`, doc https://photon.codes/docs/spectrum-ts/content/typing-indicators.md) before the agent runs and `setTyping(spaceId, false)` after the reply is queued. Best effort: 3 s cap, never throws. Not used for the web chat (`begin` returns no `typingSpaceId`) or unaddressed messages (they may get no reply). Not yet seen live on a phone.
- Voice notes: arrive as `content.type: "voice"` (`audio/x-caf`) with an `id` (audio files sent as files: `attachment` with `audio/*`). Bytes: `imessage(app).getAttachment(id, space.phone).read()` in a Node action → Convex file storage → URL to AssemblyAI (docs/07 §1 G3).

## 3. AssemblyAI — `convex/adapters/assemblyai.ts`
- Package `assemblyai`, env `ASSEMBLYAI_API_KEY`.
- Transcribe a short audio URL (Convex storage signed URL); enable language detection (EN/VI). Timeout 30 s → reply "Couldn't hear that one 🙉, can you type it?".
- Store transcript on the message; show 🎙️ badge + transcript on the board activity.
- Built Day 3 / P3.1 (`convex/adapters/assemblyai.ts`, called from `agent.process`): Photon `getAttachment(id, line).read()` → `ctx.storage.store` (`messages.audioStorageId`) → `client.transcripts.transcribe({ audio: <storage URL>, speech_models: ["assemblyai-stt-3-7"], language_detection: true }, { pollingInterval: 1000, pollingTimeout: <rest of 30 s> })` → `messages.transcript` → the agent runs on the transcript (prompt marks it as a voice note). STT-3.7 lists `en` and `vi` (docs, supported-languages). The 30 s budget covers fetch + store + transcribe. Fallback reply (in the group's language, `voiceFallback(locale)`) on: timeout, AssemblyAI `error`, empty transcript, `language_confidence` < 0.5, missing key, Photon not finding the attachment. Logged in `agentRuns` with `model: "assemblyai"`.
- **CAF:** iMessage voice notes are `audio/x-caf`; AssemblyAI docs don't list CAF ("most common audio and video formats — submit your file as-is"). Sent as-is; if the live test shows "Unsupported file format", transcoding is needed (not built).
- **🎙️ badge:** feed rows written by `wishlist.add`, `expenses.add`, `events.add` start with 🎙️ when their `sourceMessageId` is a voice note. The **transcript itself is not copied into `activity`** (changed from the line above): activity rows survive "forget me", while `messages.transcript` and the audio are deleted by it. The board can show the transcript from the message while it exists (P4.1).

## 4. Firecrawl — `convex/adapters/firecrawl.ts`
- Package `@mendable/firecrawl-js`, env `FIRECRAWL_API_KEY`.
- `scrapeProduct(url)` → use JSON/structured extraction with schema `{ title, price: string, currency, inStock: boolean, imageUrl }`; parse `price` with `parseAmount`.
- Cache by URL for 6 h (`priceSnapshots`). Respect failures: mark watch inactive after 3 consecutive failures.
- Cron: for each active watch, scrape → snapshot → `shouldNotify` → enqueue "📉 {title} for {member} dropped to {price} (was {prev})".

Implementation notes (Day 3 / P3.2):
- SDK 4.61: `new Firecrawl({ apiKey }).scrape(url, { formats: [{ type: "json", schema, prompt }], onlyMainContent, timeout: 25 s, maxAge: 6 h })` → `doc.json`. Both scrapes pass `location` from the group currency (USD → `US`/`en-US`, VND → `VN`/`vi-VN`, `locationFor` in the adapter): without it eBay was served from Japan with yen prices, which were dropped. JSON mode costs 5 credits a page. The **6 h cache is Firecrawl's `maxAge`** (a re-posted link is served from its cache), and the cron skips watches checked < ~6 h ago; `priceSnapshots` is the history, not the cache.
- Pure logic lives in `convex/lib/product.ts` (schema, `normalizeProduct`, `scrapeWithFallback`) so the watcher is tested with mocked scrapers. A price whose `currency` differs from the group's is dropped (no conversions); a price `money.ts` can't read (ranges, "from …") is dropped.
- **Link in a message:** `agent.process` scrapes the first http(s) link with Firecrawl before the model runs and puts one line in the prompt (numbers formatted by code). `addWishlistItem` passes that scrape to `wishlist.add`, which creates the watch and records the first snapshot; if Firecrawl found no price it schedules `priceWatchRun.checkWatch({ skipFirecrawl: true })` (Anchor). No clear recipient → the model asks "Who is this for?" and calls no tool.
- **Watcher:** `priceWatchRun.runAll` (cron, Node) → `priceWatch.due` (≤ 25 watches, oldest first) → scrape (Firecrawl → Anchor) → `priceWatch.record` (V8): snapshot with `source`, watch + item update (price, stock, image if none), `shouldNotify` with `lastNotifiedPriceMinor`, then a `proactive` outbox message (quiet hours apply; not sent while the group is paused; dedupe `price:<snapshotId>`) and a 📉/📦 activity line. Vietnamese groups get "📉 {title} cho {member} giảm còn {price} (trước {prev})". Back in stock: "📦 {title} for {member} is back in stock!".
- **Failures:** a check with no price and no stock info counts as a failure; 3 in a row → `active = false`. A missing API key never counts. A bought/removed item turns its watch off.

## 5. Supermemory — `convex/adapters/supermemory.ts` (built Week 5 prep, 2026-12-22)
- Package `supermemory` **v5** (namespace-first; v3/v4 routes shut down 2026-12-31), env `SUPERMEMORY_API_KEY`. Docs read 2026-12-22: https://supermemory.ai/docs/integrations/supermemory-sdk.md, `node_modules/supermemory/MIGRATION.md`.
- One **namespace** per group + member (v5 replaces container tags): `group:{groupId}:member:{memberId}` (`lib/facts.ts memberNamespace`; Convex ids only, ≤ 100 chars, `[A-Za-z0-9_:-]`).
- `rememberFact` → `memories.remember` (local row, dedupe, feed line "Noted something about X" without the fact, since the board is public by link) → `add(ns, { content, id: memoryId, dreaming: "instant" })` → `memories.setRemoteId`.
- `recallFacts` → `memories.factsFor` (local) + `search(ns, { query, limit: 5 })` (6 s timeout, no retry), merged by `lib/facts mergeFacts`.
- `addWishlistItem`: facts are read in parallel with `wishlist.add`; `lib/facts wishWarnings` (code, not the model) flags an avoided term in the wish ("allergic to wool" vs "wool sweater") or a size different from the one on file; the tool result gets "Heads-up, mention it: …".
- `suggestGifts`: Supermemory recall is merged into the local facts before `avoidTerms` / `likeTerms`.
- "@elf forget me": `forgetMember` deletes the local rows and schedules `adapters/supermemory.forgetFacts` → `namespaces.delete(ns)` (permanent; 404 = done; 3 attempts, 5 min apart).
- Without the key every Supermemory call is a no-op: local facts still drive warnings, recall and gift ideas.
- Not built yet: the board "What GroupElf knows" panel.

## 6. WorkOS — web + `convex/auth.config.ts` (SHOULD)
- AuthKit React (`@workos-inc/authkit-react`) + Convex auth config (or `@convex-dev/workos` if docs recommend). Admin mutations require `ctx.auth.getUserIdentity()` and an `admins` link to the group (claimed by entering a one-time code the bot sends in the chat: "@elf admin" → code).

## 7. Composio — `convex/adapters/composio.ts` (COULD)
- Package `@composio/core`, env `COMPOSIO_API_KEY`. Admin connects Google Calendar once; `addEvent` also creates a calendar event; store `calendarEventId`.

## 8. Sentry (SHOULD, Day 4)
- Web: `@sentry/react` init with `VITE_SENTRY_DSN`. Convex node actions: `@sentry/node` capture in `agent.process` and integrations catch blocks. Never send message text or phone ids as tags; send ids only.

Implementation notes (Day 4 / P4.2, Sentry SDK 11.28):
- Errors only: `tracesSampleRate: 0`, no Replay, no default integrations on node (`defaultIntegrations: false`, `enableOpenTelemetrySetup: false`), `dataCollection.userInfo: false`. Both SDKs are no-ops when the DSN is unset.
- Node (`convex/adapters/sentry.ts`): `captureError(err, tags, {keepMessage})`. Tags are ids only (`messageId`, `groupId`, `outboxId`, `where`). For the agent and the outbox `keepMessage: false` sends only "<where> (<ErrorName>)", since provider errors can echo prompt or message text. `beforeSend` drops request/user/extra/contexts/breadcrumbs. `flush(2000)` before the action returns.
- Web (`src/instrument.ts`, imported first in `main.tsx`; `Sentry.ErrorBoundary` around the app): URLs are scrubbed (`/g/:shareToken`, `/santa/:revealToken`, no query/hash) in events and breadcrumbs; console and input breadcrumbs dropped.
- Env: `SENTRY_DSN`, `SENTRY_ENVIRONMENT` (Convex), `VITE_SENTRY_DSN` (Vercel).

## 9a. Anchor Browser — `convex/adapters/anchor.ts` (SHOULD)
- Package `anchorbrowser`, env `ANCHORBROWSER_API_KEY` (header `anchor-api-key`). Free credits for every builder.
- Used **only as a fallback** when Firecrawl returns no price, or for stores marked `needsBrowser` after 2 Firecrawl misses.
- Call the AI web task (`POST /v1/tools/perform-web-task`) with the product URL, a prompt "extract product title, price, currency, in stock", and the same JSON schema as Firecrawl. Use `result` only when `status === "success"`; parse price with `money.ts`.
- **Always delete the session** (`DELETE /v1/sessions/{id}`) in a `finally` block; sessions bill until closed.
- Record `source: "firecrawl" | "anchor"` on each `priceSnapshots` row and show it on the board item tooltip (judges see both partners working).

Implementation notes (Day 3 / P3.2):
- SDK `anchorbrowser` 1.0.0. We call `Sessions.createSession({ body: {} })` ourselves, run `Tools.performWebTask({ body: { url, prompt, output_schema }, query: { sessionId } })`, and `Sessions.deleteSession({ path: { session_id } })` in `finally` (the SDK's `agentTask` helper only closes its Playwright connection, it does not delete the session). Auth: `client.setConfig({ auth: () => ANCHORBROWSER_API_KEY })`.
- The 1.0.0 types give the sync response as `{ data: { result } }` without `status`; the code rejects any `status` other than `"success"` when one is present, and accepts `result` as an object or a JSON string. To verify live.
- The package imports `playwright` at top level, so `anchorbrowser` is in `convex.json` → `node.externalPackages` (installed on the server, not bundled).
- `needsBrowser` is set after 2 Firecrawl checks in a row with no price; a Firecrawl price resets the count.

## 9b. Hedra — `convex/adapters/hedra.ts` (COULD, wow feature)
- Hedra v3 API, model `omnihuman-15` (audio-driven character video). Async: submit job → poll `GET /v3/jobs/{id}` or webhook → store video in Convex file storage.
- Secret Santa reveal: generate a 5–8 s "talking elf" clip saying "Psst… you're Secret Santa for {name}! Budget {budget}." Show it on `/santa/:revealToken`; text reveal shows immediately, video appears when ready (never block the reveal on Hedra).
- Verify in the API reference whether the model accepts a still elf image + audio, and which TTS/audio input to use. Cache one clip per assignment; cap at 10 clips per round.

## 9c. Treg — `convex/adapters/treg.ts` (SHOULD, Week 2)
- Treg is a model gateway (the Chorus entry calls model ids such as `replicate.image-gen.flux-schnell`). **Fetch https://treg.to/docs and https://treg.to/skill.md first** for the real endpoint, auth header, env var name and webhook signature scheme (Chorus verified ed25519 webhooks).
- `wrapItUp`: code computes stats → prompt "festive illustrated holiday card, cozy, no text" → image → Convex storage. Overlay the real numbers (gifts claimed, transfers settled, events) **as HTML on the board**, never baked by the model (models misspell text/numbers).
- Optional: one illustrative image per `suggestGifts` idea when the shop has no image.
- Cap: 3 cards per group per day; demo group 20 per hour.

Implementation notes (Day 4 / P4.3):
- Treg has no npm SDK; `convex/adapters/treg.ts` uses plain HTTP: `POST https://treg.to/call/replicate.image-gen.flux-schnell` with header `X-Treg-Token` (env `TREG_TOKEN`, the name the Treg docs use), `Idempotency-Key`, `X-Treg-Route-Max-Cost: 0.02`, body `{input: {prompt, num_outputs: 1, aspect_ratio: "4:5", output_format: "webp"}}` (~$0.003 per image).
- Image generation is async: poll `GET https://treg.to/tasks/{X-Treg-Call-Id}` every 2 s (≤ 90 s). **Verified with a live call on 2026-12-20:** the submit answers 201 with the Replicate prediction (`status: "processing"`) plus `x-treg-call-id`, `x-treg-cost-micro: 3000` and a JSON `x-treg-async` header; `/tasks/<call id>` answers `{call_id, state, status, response: {body}}` with the prediction as a JSON **string** in `response.body` (`output: ["https://…webp"]`). A team-scoped token needs no `X-Treg-Org`. The image URL expires, so it is copied into Convex storage at once.
- The prompt asks for a text-free picture; the board draws the real numbers on top as HTML (`src/board/WrappedCard.tsx`).
- No Treg webhook is used (none is documented on the pages read), so there is no signature to verify.

## 9d. "Call Grandma" — Photon voice line (COULD, Week 3–4)
- Flow: `@elf call grandma` → admin must have added grandma's number on the board with a consent checkbox → Photon voice line places the call (Chorus did this with Photon SIP → LiveKit → AssemblyAI streaming STT/TTS → LLM) → bot introduces itself, asks permission to record, asks "What would you like for Christmas?" → transcript → `addWishlistItem` calls for grandma → board updates live → chat gets "📞 Grandma wants: …".
- Hard rules: consent asked on the call before recording; no recording without a clear yes; one call per member per day; quiet hours respected; `@elf forget me` style deletion available for the called person via the admin.
- Needs a long-running worker (`worker/voice/`), so build only after the MVP is stable.

## 9. Revyl / Entire (COULD, build tooling)
- Revyl: an AI test flow for the board (open share link → see wishlist → claim item). Run in CI.
- Entire: enable session capture for the coding agent; note as build tooling in `hackathon.md`.
