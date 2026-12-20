# 07 — Day-1 gate results (G1–G5)

Verified 2026-12-19 against Photon **Stable 1.0** (`spectrum-ts` 12.18.0) and `@mastra/core` 1.91.0, Convex 1.51.
"Local" = anonymous local Convex backend on the dev machine. "Live" = a real iMessage on a real Photon line; needs a Photon project and a cloud Convex deployment (steps in §4).

## 1. Summary
| Gate | Question | Result | Evidence |
|---|---|---|---|
| G1 | Group + DM messages reach a public webhook in Convex? | **YES by docs + local test; live test PENDING** | Signed fake delivery → `200`; forged → `401 signature-mismatch`; 10-min-old → `401 stale-timestamp`; delivery logged with ids masked. Live group delivery not yet seen (needs a line in a real group, see risk R1). |
| G2 | Send from a Convex `"use node"` action? | **YES by docs (Photon tested it); ours PENDING live** | `spectrum-ts` bundles and runs in a Convex Node action; locally it stops at the credential check (`Cloud iMessage requires projectId and projectSecret`). Photon's own `@spectrum-ts/convex` README records a gRPC send from a Convex Node action that reached Spectrum Cloud. |
| G3 | Voice notes come with downloadable bytes? | **YES by docs; live PENDING** | Webhook carries `content.type: "voice"` with an `id`; bytes via `imessage(app).getAttachment(id, space.phone).read()`. Spike stores them in Convex file storage for AssemblyAI. |
| G4 | `@mastra/core` Agent bundles in a Convex Node action? | **YES (bundle + model call)** | Day 1: spike `ping` → `{ "constructed": true }` (spike removed since). Day 2: the real agent on the cloud dev deployment, via Mastra Gateway (`mastra/anthropic/claude-opus-5.5`), eval case en01 → `addWishlistItem` with the right args, money quoted. |
| G5 | Private message to one group member (Secret Santa)? | **YES by docs, with conditions; live PENDING** | DM creation works with the cloud package, but needs the raw sender id at draw time and is outbound-first (deliverability risk). Recommended design: inbound-first, see §3. **Implemented inbound-first (P4.2)**; live test still pending. |

## 2. Decisions
| Path | Decision | Why |
|---|---|---|
| Inbound | **Convex-native**: our own `httpAction` at `POST /photon/webhook` with our own signature check (`convex/lib/spectrumSignature.ts`), then `messages.ingest` before returning `200`. | `app.webhook(req, handler)` cannot work in Convex: the handler runs *after* the response, and Convex stops the isolate when the response returns. |
| Outbound | **Convex-native**: `sendOutbox` is a `"use node"` action that opens `Spectrum()`, `imessage(app).space.get(spaceId)`, `space.send(text)`, `app.stop()`. | There is no HTTP send endpoint; the SDK talks gRPC. Requires `convex.json` `node.externalPackages` for the gRPC peers + `convex/spikes/grpcPeers.ts` (to become `convex/integrations/grpcPeers.ts`). |
| Agent | **Convex-native**: Mastra `Agent` inside `agent.process` (`"use node"`). | G4 bundle check passed; Convex Node runtime is Node 24, Mastra needs ≥ 22.13. |
| Bridge worker | **Not needed** unless the live G1/G2 test fails. Fallback scripts are ready in `spikes/` (`for await … of app.messages`). | |
| `@spectrum-ts/convex` component | **Not used now**; we copy its patterns. | v0.1.1, its docs page is not published yet, it stores raw inbound messages (sender ids are phone numbers) in its own tables, which breaks our privacy rule, and its sender supports text/markdown only. Revisit if the privacy issue is solved. |

## 3. Facts that change the spec
1. **Sender ids are phone numbers.** Doc: "for iMessage it's the E.164 phone number". Hash at ingest (already planned).
2. **DM space ids contain the phone number** (`any;-;+<E.164>`). So `members.dmSpaceId` would store a phone number. Proposal: drop `dmSpaceId`; reply inside the DM delivery's own space instead.
3. **Secret Santa (G5) should be inbound-first.** Bot-opened DMs are "new conversations" (limit 50 per line per day) and show Apple's "Report Junk" banner. Flow: group gets "🎅 Drawn! DM me `santa` to see yours" → member DMs the line → we match `senderHash` (same sender id in group and DM) → reply with the receiver name (or `/santa/<token>` link) in that DM. No phone or DM id stored.
4. **Webhook payload never carries bytes or links.** Voice/attachments: fetch by `id` from a Node action. `richlink` carries only `url`.
5. **Replies are wrapped:** `content.type === "reply"` holds the real content in `content.content`. Albums arrive as `type: "group"` with `items`.
6. **Groups depend on the plan.** Free/Pro = shared pool: "A normal iMessage from a number that may differ across recipients", "No group creation or inbound group-change events". Business = dedicated line with group support. Existing group chats are listed as supported on the cloud package, but whether a shared-pool line works when added to a family group is the main thing the live G1 test must answer.
7. **Webhooks are at-least-once**; dedupe on `message.id` (planned as `photonMessageId`). Retries: up to 6 attempts over tens of seconds; endpoint must be public HTTPS (no localhost).
8. **The local Convex backend can't push while `convex.json` lists `externalPackages`** (500 / EXDEV on Windows). Day-to-day development needs a cloud dev deployment (`npx convex login`). To push locally anyway, rename `convex.json` for that run.

## 4. How to run the live tests (you set the secrets)
**One-time setup**
1. Photon dashboard (https://app.photon.codes, Stable): create a project; copy **Project ID** and **Secret** from Settings. Decide the plan (Free/Pro shared pool vs Business dedicated, see §3.6).
2. Cloud Convex deployment: `npx convex login`, then `npx convex dev` (keep it running). Note the deployment's `https://<name>.convex.site` URL.
3. Secrets:
   ```
   npx convex env set SPECTRUM_PROJECT_ID <project id>
   npx convex env set SPECTRUM_PROJECT_SECRET <secret>
   ```
4. Photon dashboard → **Webhook** tab → add `https://<name>.convex.site/photon/webhook`. The signing secret is shown **once**:
   ```
   npx convex env set SPECTRUM_WEBHOOK_SECRET <signing secret>
   npx convex env set SENDER_HASH_SECRET <32+ random chars, e.g. openssl rand -hex 32>
   npx convex env set PUBLIC_APP_URL <the board's URL, e.g. https://<app>.vercel.app>
   ```
   Without `SENDER_HASH_SECRET` the webhook answers 500 (Photon retries).
5. Watch logs in a second terminal: `npx convex logs`.

Since Day 2 / P2.1 the webhook is the real ingest path (the Day-1 spike handler was removed); logs carry no ids.
**G1 + G2:** from your iPhone, DM the line `hi` → expect `[photon] dm text → intro` and the GroupElf intro on the phone (sent by `outboxSend.send`; a failure logs `[outbox] send failed (attempt n): …`). Then make a group (you + one other person + the line) and send `hello elf` → `[photon] group text → queued`, the welcome (English by default) with the board link in the group, and a new row in `groups` (dashboard). `@elf privacy` → `→ command` and the privacy notice. (The agent is a stub until P2.2: no reply to normal messages yet.)
**G3:** send a voice note in the group → `[photon] group audio → queued`; since Day 3 / P3.1 the agent fetches the bytes, stores them (`messages.audioStorageId`) and transcribes them (needs `ASSEMBLYAI_API_KEY`); `[voice] …` in the logs means it fell back.
**Price watch (Day 3 / P3.2):** `npx convex env set FIRECRAWL_API_KEY …` (and `ANCHORBROWSER_API_KEY …` for the fallback). Post a product link in the group ("@elf for mom <link>") → the reply names the product and its price; `priceSnapshots` gets a row with `source: "firecrawl"`. Force a check: `npx convex run priceWatchRun:checkWatch '{"watchId":"…"}'`; run the cron by hand: `npx convex run priceWatchRun:runAll`. Simulated drop (demo groups only): `npx convex run demo:forcePriceCheck '{"itemId":"…","fakePriceMinor":790000}'` → "📉 … (simulated price drop)". Not yet run live (no keys set).
**G4:** done (see §1). Model through Mastra Gateway: `npx convex env set AGENT_MODEL mastra/<provider>/<model>` + `MASTRA_GATEWAY_API_KEY`, then `npm run eval` (30 cases, score table) or `npx convex run agent/evals:run '{"only":"en01"}'` for one call.
**G5 (and bridge fallback):** create `spikes/.env.spike` (gitignored) with `SPECTRUM_PROJECT_ID=` and `SPECTRUM_PROJECT_SECRET=`, then
   ```
   npx -y tsx --env-file=spikes/.env.spike spikes/g5-dm.ts
   ```
   In the group type `dm me` (tests A, bot-opened DM); in a DM type `santa` (tests B, inbound-first; prints whether the same sender id was seen in the group).
   If G1 fails over webhooks, run `spikes/g1-receive.ts` / `spikes/g3-voice.ts` the same way: they use the long-lived stream instead.

Record each live result below with the date and the log line.

## 5. Live results
| Gate | Date | Result | Log line / note |
|---|---|---|---|
| G1 DM | | | |
| G1 group | | | |
| G2 | | | |
| G3 | | | |
| G4 model call | 2026-12-19 | PASS | `npx convex run agent/evals:run '{"only":"en01"}'` → tool 100% · args 100% · no money invented 100% (`mastra/anthropic/claude-opus-5.5`) |
| G5 A (bot-opened DM) | | | |
| G5 B (inbound-first) | | | |

## 6. Doc quotes relied on
- Webhook handler timing — https://photon.codes/docs/spectrum-ts/webhooks.md: "The handler is invoked **fire-and-forget** — it runs after the HTTP response is sent."
- Signature — https://photon.codes/docs/webhooks/verifying-signatures.md: "Recompute the HMAC locally: `HMAC-SHA256(signingSecret, "v0:" + timestamp + ":" + rawBody)`."
- Space and sender shape — https://photon.codes/docs/webhooks/events.md: "`type` | `"dm" \| "group"`"; "For iMessage DMs, looks like `any;-;+<E.164>`; for groups, a chat GUID"; sender id "for iMessage it's the E.164 phone number".
- No HTTP send — same page: "There is no public HTTP send-message endpoint, and no "get space by id" call — to reply, run a separate SDK instance".
- Voice bytes — same page: "To pull the bytes, run a `spectrum-ts` instance … and hand the `id` to the provider's `getAttachment`" (`im.getAttachment(content.id, space.phone)` → `file.read()`).
- Line model — https://photon.codes/docs/spectrum-ts/providers/imessage/connection-and-routing.md: "Free / Pro | Shared pool … No group creation or inbound group-change events."
- Deliverability — https://photon.codes/docs/best-practices/imessage-deliverability.md: "Inbound-first integrations never surface the "Report Junk" banner"; "50 new conversations per line per day".
- Convex sends — `@spectrum-ts/convex` README (npm, v0.1.1): "a Convex isolate is frozen the moment the response is returned"; "gRPC transport | Reached Spectrum Cloud from a Convex Node action"; "`node.externalPackages` is not honoured by the anonymous local backend".
- Mastra — https://mastra.ai/docs/agents/overview.md: "The constructor takes `{ id, name, instructions, model }`. The `model` property is a string."; tools "MUST be defined via `createTool()`"; "any `openai/<model>` requires `OPENAI_API_KEY`".
- Firecrawl — https://docs.firecrawl.dev (JSON mode): `formats: [{ type: "json", schema, prompt }]` → `doc.json`; "5 credits per page" in JSON mode; `maxAge` default 2 days, `0` = always fresh. Confirmed against `@mendable/firecrawl-js` 4.61 types: `scrape(url, options?): Promise<Document>`, `Document.json?`.
- Anchor Browser — https://docs.anchorbrowser.io/skill.md: "A task starts its own browser session and leaves it open" → always delete it. Confirmed against `anchorbrowser` 1.0.0 types: `Tools.performWebTask({ body: { url, prompt, output_schema }, query: { sessionId } })`, `Sessions.createSession`, `Sessions.deleteSession({ path: { session_id } })`; the package imports `playwright` at load time (hence `node.externalPackages`).
- Sentry — `@sentry/node` / `@sentry/react` 11.28 types: `init({ dsn, environment, tracesSampleRate, defaultIntegrations, enableOpenTelemetrySetup, dataCollection, beforeSend, beforeBreadcrumb })`, `captureException`, `withScope(scope => scope.setTag(...))`, `flush(timeout)`, `ErrorBoundary`. Docs: "import the instrument file before any other module".
- Convex deploy — `node_modules/convex/docs` (production hosting): Vercel build command `npx convex deploy --cmd 'npm run build'` with a Production `CONVEX_DEPLOY_KEY`; `convex deploy` sets `VITE_CONVEX_URL` for the build; `npx convex env set --prod`, `npx convex run --prod`, `npx convex logs --prod`.
- Treg — https://treg.to/docs: "Prefix any catalogued endpoint id with `/call/`"; "Authenticated requests carry `X-Treg-Token: <token>`"; "You make the real upstream request — the provider's own path, its own parameters, its own response." https://treg.to/skill.md: "Video and image generation is an asynchronous task."; "Result URLs expire. Download promptly". https://treg.to/catalog/platforms/image-gen: flux-schnell async `status` (`succeeded` / `failed`, `canceled`), result at `output`, interval 2 s. https://treg.to/openapi.json: `GET /tasks/{call_id}` "Poll the task once". Live call 2026-12-20 (dev, team token): `POST /call/replicate.image-gen.flux-schnell` → 201, `x-treg-async: {"id_from":"id","poll":{"endpoint":"replicate.predictions.get","param":{"in":"pathParams","name":"id"}},"status":{"path":"status","success":["succeeded"],"failure":["failed","canceled"]},"result":{"path":"output"},"interval":2}`, `x-treg-cost-micro: 3000`; `GET /tasks/<x-treg-call-id>` → `{state, status, response: {body: "<prediction JSON string>"}}`. `GET /call/replicate.predictions.get/<id>` is refused ("takes no URL path").
- Env vars in Node actions (dev, Convex 1.51, Day 5): after `npx convex env set AGENT_MODEL …`, `"use node"` actions kept returning the old value, even after `npx convex dev --once` pushes; the default (V8) runtime saw the new one. GroupElf now reads `AGENT_MODEL` in the `agent.data.begin` mutation. Cause not confirmed.
- Gift ideas, verified live on dev (Day 4): Tiki search page + JSON listing schema → 8 priced products in ~30 s (Fahasa 42 products, 64 s). eBay search page (USD demo) → 3 ideas under $40 with real prices; "@elf add 1" put one on Emma's wishlist with its price and a watch. Firecrawl web search (USD) → only 1 priced idea. Anchor returned "402 Insufficient credits balance" (account needs credits).
- Firecrawl search — https://docs.firecrawl.dev/features/search: `firecrawl.search('firecrawl', { limit: 3, scrapeOptions: { formats: ['markdown'] } })`; "access web results with `result.web`"; "2 credits per 10 results"; JSON mode "4 additional credits per webpage". API reference: `country` "ISO country code for geo-targeting search results"; result `url`, `metadata.sourceURL`. JSON-mode inside search is not demonstrated, so GroupElf searches links only and scrapes each with `scrape()`. Confirmed against `@mendable/firecrawl-js` 4.61 types: `search(query, req?): Promise<SearchData>`, `SearchData.web?: Array<SearchResultWeb | Document>`.
- Rate limiter — `@convex-dev/rate-limiter` README (installed version): `app.use(rateLimiter)` in `convex.config.ts`; `new RateLimiter(components.rateLimiter, { name: { kind: "fixed window", rate, period } })`; `rateLimiter.limit(ctx, name, { key })` → `{ ok, retryAfter }`; tests: `@convex-dev/rate-limiter/test` `register(t)`.
- Convex Node version — `node_modules/convex/docs/functions/runtimes.mdx`: "By default, all actions ran in the Node.js environment are executed in Node.js 24."

## 7. Spike files (delete after Day 2 replaces them)
`convex/spikes/photonSend.ts` (G2, G3), `spikes/g1-receive.ts`, `spikes/g3-voice.ts`, `spikes/g5-dm.ts`, `spikes/_shared.ts`. Kept as product code: `convex/lib/spectrumSignature.ts` (+ tests), `convex.json`, `convex/convex.config.ts`. Replaced in Day 2 / P2.1: the G1 spike webhook (now `convex/integrations/photonWebhook.ts`); `grpcPeers.ts` moved to `convex/integrations/`. Removed in Day 2: `convex/spikes/mastraAgent.ts` (G4, superseded by `convex/agent/` + evals).
