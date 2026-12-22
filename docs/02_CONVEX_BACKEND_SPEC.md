# 02 — Convex Backend Spec

Follow Convex best practices: validators on every function (`args` + `returns`), `internal*` functions for anything the agent or webhook calls, indexes for every query filter (no `.filter()` on large tables), actions never touch `ctx.db` directly.

## 1. Schema (`convex/schema.ts`)
```ts
groups: defineTable({
  photonSpaceId: v.string(),
  name: v.string(),
  currency: v.string(),            // ISO 4217, default "USD" (VND supported)
  minorDigits: v.number(),         // VND 0, USD 2
  shareToken: v.string(),          // 24+ char random, for read-only board
  locale: v.union(v.literal("en"), v.literal("vi")),
  channel: v.union(v.literal("imessage"), v.literal("web")),   // "web" = Try-it-now demo chat
  timezone: v.string(),            // IANA, default "America/New_York"
  paused: v.boolean(),             // set by "@elf stop", cleared by "@elf start"
  quietStartHour: v.number(),      // default 22 — no proactive messages (price alerts, digests)
  quietEndHour: v.number(),        // default 8
  welcomedAt: v.optional(v.number()), // privacy welcome notice sent
  isDemo: v.boolean(),
  createdAt: v.number(),
}).index("by_space", ["photonSpaceId"]).index("by_share", ["shareToken"]),

members: defineTable({
  groupId: v.id("groups"),
  senderHash: v.string(),          // HMAC-SHA256(photon sender id, SENDER_HASH_SECRET). Raw phone/email is NEVER stored
  displayName: v.string(),
  aliases: v.array(v.string()),    // "mom", "grandma", "Emma"
  isBot: v.boolean(),
  joinedAt: v.number(),
}).index("by_group", ["groupId"]).index("by_group_sender", ["groupId", "senderHash"])
  .index("by_sender", ["senderHash"]),  // "forget me" in a DM forgets you in every group
// No dmSpaceId (changed Day 2 / P2.1): a Photon DM space id is "any;-;+<phone>",
// so storing it would store the phone number. DM replies use the sealed outbox target.

messages: defineTable({
  groupId: v.id("groups"),
  memberId: v.id("members"),
  photonMessageId: v.string(),
  kind: v.union(v.literal("text"), v.literal("audio"), v.literal("image"), v.literal("other")),
  text: v.optional(v.string()),
  audioStorageId: v.optional(v.id("_storage")),
  // Photon attachment/voice id + our line, to fetch the bytes later (webhooks carry no bytes)
  attachment: v.optional(v.object({ id: v.string(), mimeType: v.string(), line: v.optional(v.string()) })),
  transcript: v.optional(v.string()),
  urls: v.array(v.string()),
  isDm: v.boolean(),
  status: v.union(v.literal("queued"), v.literal("processing"), v.literal("done"),
                  v.literal("ignored"), v.literal("failed")),
  createdAt: v.number(),
}).index("by_photon_id", ["photonMessageId"]).index("by_group_time", ["groupId", "createdAt"])
  .index("by_member", ["memberId"]),           // "forget me"

dmEvents: defineTable({                        // DM deliveries: idempotency only, no content, no space id
  photonMessageId: v.string(),
  senderHash: v.string(),
  createdAt: v.number(),
}).index("by_photon_id", ["photonMessageId"]),

wishlistItems: defineTable({
  groupId: v.id("groups"),
  forMemberId: v.id("members"),
  addedByMemberId: v.id("members"),
  title: v.string(),
  notes: v.optional(v.string()),   // size, color
  url: v.optional(v.string()),
  imageUrl: v.optional(v.string()),
  budgetMinor: v.optional(v.number()),
  priceMinor: v.optional(v.number()),
  inStock: v.optional(v.boolean()),
  claimedByMemberId: v.optional(v.id("members")),
  status: v.union(v.literal("open"), v.literal("claimed"), v.literal("bought"), v.literal("removed")),
  sourceMessageId: v.optional(v.id("messages")),
  createdAt: v.number(),
}).index("by_group", ["groupId"]).index("by_group_for", ["groupId", "forMemberId"]),

priceWatches: defineTable({
  itemId: v.id("wishlistItems"),
  url: v.string(),
  lastPriceMinor: v.optional(v.number()),
  lowestPriceMinor: v.optional(v.number()),
  lastCheckedAt: v.optional(v.number()),
  lastInStock: v.optional(v.boolean()),
  lastNotifiedPriceMinor: v.optional(v.number()), // price in the last drop alert (lib/priceRule)
  failures: v.optional(v.number()), // consecutive failed checks; 3 → active = false
  firecrawlMisses: v.optional(v.number()), // consecutive Firecrawl checks with no price
  needsBrowser: v.optional(v.boolean()), // 2 misses → Anchor first (03 §9a)
  active: v.boolean(),
}).index("by_active", ["active"]).index("by_item", ["itemId"]),

priceSnapshots: defineTable({
  watchId: v.id("priceWatches"),
  priceMinor: v.optional(v.number()),
  inStock: v.optional(v.boolean()),
  checkedAt: v.number(),
  source: v.optional(v.union(v.literal("firecrawl"), v.literal("anchor"), v.literal("simulated"))), // UI labels "simulated price drop"
}).index("by_watch", ["watchId", "checkedAt"]),

expenses: defineTable({
  groupId: v.id("groups"),
  paidByMemberId: v.id("members"),
  amountMinor: v.number(),
  description: v.string(),
  splitAmong: v.array(v.id("members")),  // empty = all non-bot members at creation time (resolved & stored)
  sourceMessageId: v.optional(v.id("messages")),
  deleted: v.boolean(),
  createdAt: v.number(),
}).index("by_group", ["groupId"]),

events: defineTable({
  groupId: v.id("groups"),
  title: v.string(),
  startsAt: v.number(),            // epoch ms; group timezone stored on group later
  location: v.optional(v.string()),
  calendarEventId: v.optional(v.string()), // Composio
  sourceMessageId: v.optional(v.id("messages")),
  createdAt: v.number(),
}).index("by_group_time", ["groupId", "startsAt"]),

santaRounds: defineTable({
  groupId: v.id("groups"),
  status: v.union(v.literal("drawn"), v.literal("cancelled")),
  budgetMinor: v.optional(v.number()),
  participantIds: v.array(v.id("members")),
  createdAt: v.number(),
}).index("by_group", ["groupId"]),

santaAssignments: defineTable({           // NEVER exposed by public queries
  roundId: v.id("santaRounds"),
  giverId: v.id("members"),
  receiverId: v.id("members"),
  revealToken: v.string(),
}).index("by_round", ["roundId"]).index("by_token", ["revealToken"]),

memories: defineTable({                   // local mirror of Supermemory writes, for board + audit
  groupId: v.id("groups"),
  aboutMemberId: v.id("members"),
  fact: v.string(),
  supermemoryId: v.optional(v.string()),
  createdAt: v.number(),
}).index("by_group_member", ["groupId", "aboutMemberId"]),

outbox: defineTable({
  groupId: v.optional(v.id("groups")),        // absent for DM replies
  // A group chat GUID is stored as is; a DM space id contains the phone number,
  // so it is stored sealed (AES-GCM, key derived from SENDER_HASH_SECRET, lib/crypto.ts).
  target: v.union(
    v.object({ kind: v.literal("space"), spaceId: v.string() }),
    v.object({ kind: v.literal("dm"), sealed: v.string() }),
  ),
  text: v.string(),
  kind: v.union(v.literal("reply"), v.literal("proactive"), v.literal("system")), // only proactive obeys quiet hours
  status: v.union(v.literal("pending"), v.literal("sending"), v.literal("sent"), v.literal("failed")),
  attempts: v.number(),                       // max 3; backoff 30 s, 2 min
  dedupeKey: v.string(),
  sendAfter: v.number(),                      // quiet hours and retry backoff
  lastError: v.optional(v.string()),
  sentAt: v.optional(v.number()),
  createdAt: v.number(),
}).index("by_status_sendAfter", ["status", "sendAfter"]).index("by_dedupe", ["dedupeKey"]).index("by_group_time", ["groupId", "createdAt"]), // by_group_time: web chat feed + demo reset (P4.3)

giftIdeas: defineTable({                   // suggestGifts results (P4.4); prices from scraped pages only
  groupId: v.id("groups"), forMemberId: v.id("members"), budgetMinor: v.optional(v.number()),
  ideas: v.array(v.object({ title: v.string(), url: v.string(), priceMinor: v.number(), imageUrl: v.optional(v.string()),
    source: v.union(v.literal("firecrawl"), v.literal("anchor")) })),
  sourceMessageId: v.optional(v.id("messages")), createdAt: v.number(),
}).index("by_group", ["groupId", "createdAt"]),

wrappedCards: defineTable({                // Treg "Family Wrapped" image
  groupId: v.id("groups"),
  storageId: v.id("_storage"),
  model: v.string(),
  stats: v.object({ giftsClaimed: v.number(), giftsBought: v.number(), settledTransfers: v.number(), events: v.number() }),
  createdAt: v.number(),
}).index("by_group", ["groupId", "createdAt"]),

calls: defineTable({                       // COULD: "@elf call grandma" (Photon voice)
  groupId: v.id("groups"),
  forMemberId: v.id("members"),
  requestedByMemberId: v.id("members"),
  status: v.union(v.literal("requested"), v.literal("calling"), v.literal("done"),
                  v.literal("declined"), v.literal("failed")),
  consentGiven: v.boolean(),
  transcript: v.optional(v.string()),
  createdAt: v.number(),
}).index("by_group", ["groupId"]),

activity: defineTable({
  groupId: v.id("groups"),
  icon: v.string(),                 // emoji
  text: v.string(),                 // human sentence, no personal data
  createdAt: v.number(),
}).index("by_group_time", ["groupId", "createdAt"]),

agentRuns: defineTable({
  messageId: v.id("messages"),
  input: v.string(),
  toolCalls: v.array(v.object({ name: v.string(), args: v.string(), ok: v.boolean() })),
  reply: v.optional(v.string()),
  model: v.string(),
  latencyMs: v.number(),
  error: v.optional(v.string()),
  createdAt: v.number(),
}).index("by_message", ["messageId"]),
```

## 2. Pure libraries (`convex/lib/`) — 100% unit tested with vitest
### `money.ts`
- `parseAmount(raw: string, currency, minorDigits): number | null` → integer minor units.
  - Must handle: `1,200,000` `1.200.000` (VND) `1.2tr` `1tr2` `500k` `500 nghìn` `$45` `45.50` `45,50 €`.
  - Rejects negatives, NaN, > 10^12.
  - Implemented rules (Day 1): one separator + exactly 3 digits = thousands (`1.200` → 1,200); otherwise decimal (`45,50`). With both `.` and `,`, the last one is the decimal mark. Multipliers `k/nghìn/ngàn`, `tr/triệu/củ/m`, `tỷ`; digits after a multiplier are decimals (`1tr2`, `2k5`). A currency marker (`$`, `€`, `đ`, `bucks`, …) that differs from the group currency → `null`. More precision than the currency allows (`45.5` đồng) → `null`. Zero → `null`. Filler words like `under`, `tầm`, `dưới` are ignored.
- `formatAmount(minor, currency, locale)`.
### `settle.ts`
- `computeBalances(expenses, memberIds) → Map<memberId, netMinor>`; split with **largest-remainder** so sum is exact (remainder assigned deterministically by sorted memberId).
- `settleUp(balances) → Array<{from, to, amountMinor}>` greedy max-creditor/max-debtor; deterministic tie-break by id. Invariant: sum of transfers clears all balances.
### `santa.ts`
- `drawDerangement(ids, exclusions, rng) → Map<giver, receiver>`; no self-assignment, honors exclusion pairs (unordered: `[a, b]` blocks a→b and b→a), retries up to 1000 then throws `SantaImpossible`. RNG injectable for tests; production uses `crypto.getRandomValues`.
### `priceRule.ts`
- `shouldNotify(prev, next, lastNotifiedPriceMinor?)` → `"back_in_stock"` if `false→true` (checked first), else `"drop"` if price fell ≥ 5% **and** ≥ 1 minor unit and is still in stock, else `null`. Never notify twice for the same price: pass the price of the last alert; a new drop must go below it (stored as `priceWatches.lastNotifiedPriceMinor`).
### `text.ts`
- `extractUrls`, `mentionsElf` (`elf`, `@elf`, `groupelf`, `yêu tinh` case-insensitive), `truncateReply(280)`.

## 3. Public queries (board) — all take `shareToken`, return no phone ids
| Function | Returns |
|---|---|
| `board.getGroup({shareToken})` | name, currency, locale, timezone, paused, isDemo, members `{id, displayName}` (non-bot, not forgotten). `returns` validator enforces it |
| `board.wishlists({shareToken, viewerMemberId?})` | items grouped by recipient (one column per member, join order; removed items left out). **Surprise protection:** claims (status claimed/bought, claimer name) are shown only to a viewer who picked "I am…" and is not the recipient; the recipient **and anyone who hasn't picked** see every wish as open. Per item also: `dropPercent` (vs highest of the last 30 snapshots, ≥ 5%), `simulated` (latest snapshot source), `watched`, `source` voice/link/text |
| `board.balances({shareToken})` | total, expenses list (not deleted, newest 100), per-member net by name, settle-up transfers |
| `board.events({shareToken, from?})` | events with `startsAt ≥ from`; the board passes now − 2 h rounded to the hour (no `Date.now()` in the query, so it stays cacheable) |
| `board.activity({shareToken, limit})` | latest feed items (1–50, default 30) |
| `board.priceHistory({shareToken, itemId})` | last 30 snapshots, oldest first, with `source` |
| `board.claimFromBoard({shareToken, memberId, itemId})` (mutation) | "I'll get this" for the "I am…" member; same rules as the chat claim; feed says only "A gift was claimed". No login yet (WorkOS later), so it trusts the share link like the board does |
| `santa.reveal({revealToken})` | receiver display name + budget (formatted) + group name only |

## 4. Internal mutations (called by agent tools)
Ingest (called by the webhook only): `messages.ingest` (group: idempotent on `photonMessageId`; upserts group by `photonSpaceId` and member by `(groupId, senderHash)`; runs §4.1 commands; else stores `queued` and schedules `agent.process.run`), `dm.ingest` (1:1: idempotent via `dmEvents`; handles §4.1 commands without the mention; any other text gets a short intro).

Agent tools (each returns `{ok, message}`; built Day 2 / P2.2 unless marked later): `wishlist.add`, `wishlist.claim`, `wishlist.markBought` (later), scrape attached via `wishlist.add({scrape})` (P3.2), `expenses.add`, `expenses.undoLast`, `expenses.balancesForAgent` (query), `events.add`, `santa.createRound`, `memories.add`, `outbox.enqueueMessage` (dedupe by key; helper `enqueue` for mutations), `activity.log`, `messages.setStatus`, `agentRuns.insert`.

Every mutation that changes the board also writes one `activity` row.

### 4.1 Safety & privacy mutations (handled in code BEFORE the agent runs — no LLM involved)
| Command (EN / VI) | Mutation | Effect |
|---|---|---|
| `@elf stop` / `@elf dừng` | `groups.pause` | `paused = true`; bot replies once "Paused. Say @elf start to wake me." then stays silent (still ingests nothing new) |
| `@elf start` / `@elf bật` | `groups.resume` | `paused = false` |
| `@elf forget me` / `@elf xoá tôi` | `members.forget` | deletes that member's wishlist items they added *for themselves*, their memories (local + Supermemory), their messages' text/transcripts/audio; anonymises the member to "Former member"; keeps expense amounts (needed for others' balances) with payer shown as "Former member" |
| `@elf privacy` / `@elf riêng tư` | — | re-sends the privacy notice (+ board link) |

Implementation notes (Day 2 / P2.1): parsing is `lib/text.ts parseCommand`; the command must be the whole message, and in a group it must start or end with the mention (`@elf`, `elf`, `groupelf`, `yêu tinh`); accents optional (`dung`, `xoa toi`). A command's message row is stored **without text** (status `done`) so redeliveries stay idempotent. While paused only `start`, `forget me` and `privacy` work; any other message is dropped without storing it (no new member either). In a DM the mention is optional; `forget me` there forgets the sender in **every** group (`members.by_sender`); `stop/start` answer "use this in the group". `forget` also scrubs `agentRuns.input/reply/toolCalls` of their messages, deletes their price watches + snapshots, and replaces `senderHash` with `forgotten:<random>` so a later message starts a fresh member. Supermemory deletion is a TODO until Supermemory is wired.
- **Welcome notice** on first message in a new group (sets `welcomedAt`, outbox `system`, dedupe `welcome:<groupId>`): in the group's language (`lib/notices.ts`: English by default, Vietnamese when `locale` is `vi`; DMs are English), the board link `<PUBLIC_APP_URL>/g/<shareToken>`, what GroupElf stores (names, wishlist, expenses, events, short facts), what it never stores (phone numbers, other chats), and the commands above.
- **New group defaults:** `shareToken` 24 chars (18 random bytes, base64url), `USD`/`minorDigits 2`, `locale en`, `America/New_York`, quiet 22→8 (changed Day 4 for the global submission; a Vietnamese group is `VND`/`0`/`vi`/`Asia/Ho_Chi_Minh`, set by hand for now). **New member:** `displayName "Member N"` (Photon sends no names) until the agent learns a name.
- **Quiet hours:** `outbox` jobs of type `proactive` (price alerts, digests) scheduled during `quietStartHour–quietEndHour` (group timezone) are deferred to `quietEndHour`. Direct replies are never deferred.
- `SENDER_HASH_SECRET` is a Convex env var; rotate = re-identify on next message.

## 5. HTTP (`convex/http.ts`)
- `POST /photon/webhook` (`convex/webhooks/photon.ts`) — verify signature per Photon "verifying signatures" doc (raw body, timestamp freshness ≤ 5 min, HMAC, constant-time compare) → 401/400 on failure; missing `SPECTRUM_WEBHOOK_SECRET`/`SENDER_HASH_SECRET` → 500. Parse with `lib/photonPayload.ts` (unsupported events → 200, nothing stored). Hash the sender **in the httpAction** (raw id never reaches a mutation); seal a DM space id. Group → `messages.ingest`, DM → `dm.ingest`; the mutation runs **before** the 200, and a failure returns 500 so Photon retries.
- `GET /health` — `{ ok: true, time }`.

## 6. Crons (`convex/crons.ts`)
- `priceWatch.run` every 6 h = `priceWatchRun.runAll` (Node): `priceWatch.due` → Firecrawl, Anchor fallback → `priceWatch.record` (see 03 §4). Demo: callable manually via `demo.forcePriceCheck`.
- `outbox.retry` every 1 min for `pending` older than 30 s (25 per run). Send path: `outboxSend.send` (Node action) → `outbox.claim` (pending + due → `sending`, attempts+1) → Photon → `outbox.markResult` (`sent` / back to `pending` with backoff / `failed` after 3). Known gap: a row stuck in `sending` (action crashed mid-send) is not re-queued yet.

## 7. Demo helpers (`convex/demo.ts`, internal + guarded by `isDemo`)
- `demo.seed` — creates the English "Carter Family 🎄" group (USD, `locale en`, Emma, Leo, Mom, Dad, Grandma) with 5 members, 4 wishlist items, 3 expenses, 1 event. Implemented (P4.1): `shareToken: "demo"` (so the board is `/g/demo`), `channel: "web"`, idempotent; one wish has a simulated price history; demo members use `senderHash: "demo:<n>"` (grandma `offline:`). The price cron never scrapes demo groups.
- `demo.reset` — deletes only `isDemo` group data. Implemented (P4.2): deletes every `isDemo` group and all its rows (items, watches, snapshots, Santa rounds + assignments, messages + agent runs + audio, expenses, events, activity, memories, calls, wrapped cards + storage, members), throws if handed a non-demo group, then reseeds. Outbox rows are deleted too (see §7b). A cron runs it every hour so the public demo board heals itself.
- `demo.forcePriceCheck({itemId, fakePriceMinor?})` — runs the watcher; with `fakePriceMinor` simulates a drop (UI must label "simulated" when used). Implemented (P3.2): the fake price is refused outside `isDemo` groups and must be a positive integer; it writes a snapshot with `source: "simulated"` and the alert ends with "(simulated price drop)". Returns `{status: "no_watch"}` for an item without a link. A drop alert needs an earlier real (or simulated) price to compare with.

### 7b. "Try it now" web chat (implemented Day 4 / P4.3, `convex/webChat.ts`)
- The demo group has `channel: "web"`. Public, but only for the demo group (`shareToken: "demo"`) and only as its pretend members (`senderHash: "demo:<n>"`; ids checked with `normalizeId`).
- `webChat.send({clientId, clientMessageId, memberId, text?, audioStorageId?})` → the same `ingestGroupMessage` helper the Photon `messages.ingest` uses (idempotent on `"web:" + clientMessageId`, commands first, then `agent.process`). Text ≤ 500 chars; audio must be `audio/*` ≤ 2 MB, otherwise the file is deleted. `@elf forget me` is refused in demo groups (it would erase a shared pretend person).
- `webChat.generateUploadUrl({clientId})` for browser voice notes → storage → `agent.process` transcribes `messages.audioStorageId` with AssemblyAI (same 30 s budget).
- `webChat.feed()` → group name, 3 pickable people, last 40 entries (members' messages + GroupElf's **sent** outbox rows), display names only.
- Outbox: `claim` reports `web: true` for a web-channel group; `outboxSend` then marks the row sent without calling Photon. New index `outbox.by_group_time`.
- Rate limits (`@convex-dev/rate-limiter`, `convex/rateLimits.ts`): `webMessage` 20 / 10 min per browser (`clientId` = random id in localStorage), `webUpload` 10 / 10 min, `webAll` 300 / 10 min overall, `wrappedCard` 3 / day per group, `wrappedDemo` 20 / hour.
- `demo.reset` (hourly cron) now also deletes the group's outbox rows, so the chat history resets too.

### 7d. Gift ideas (implemented Day 4 / P4.4, `convex/gifts.ts`)
- Table `giftIdeas` `{groupId, forMemberId, budgetMinor?, ideas: [{title, url, priceMinor, imageUrl?, source: "firecrawl"|"anchor"}], sourceMessageId?, createdAt}`, index `by_group [groupId, createdAt]`. Prices are only ever from scraped pages. Deleted by `demo.reset` and by `forget me` (ideas made for that person).
- `gifts.context` (internal query): resolves the person, parses the budget with lib/money, reads facts from `memories` (agent/process.ts merges Supermemory recall, docs/03 §5) → `avoid` / `likes` terms (`lib/gifts.ts`).
- `gifts.save`: stores the list, sends the numbered list written by code (`ideasText`), logs "N gift ideas found for X" (no prices, no products).
- `gifts.pick({n})`: idea n of the latest list if under 24 h old; the `addSuggestedGift` tool then calls `wishlist.add` with the scraped price, so the new wish starts with a price watch.
- `wishlist.add` dedupe (same member, open items): same link → "Already on the list"; a link for a wish already there without one → the link is added to it ("Added the link to"); no link and a matching title (`sameWish`) → "Already on the list", and the existing link and budget are kept (a missing budget is filled in).
- `demo.seed` adds 3 facts (Emma: likes music and books, allergic to wool; Mom: likes gardening).

### 7c. Family Wrapped (implemented Day 4 / P4.3, `convex/wrapped.ts`, `convex/wrappedRun.ts`)
- `wrapped.request` (tool `wrapItUp`): needs `TREG_TOKEN`, checks the cap, schedules `wrappedRun.generate`.
- `wrappedRun.generate` (Node): Treg image → storage → `wrapped.save`, which counts the stats in code (gifts claimed/bought, settle-up transfer count, events), stores `wrappedCards`, logs activity and posts the board link. Failure → one short "couldn't make the card" reply.
- Public `board.wrapped({shareToken})` → latest card `{imageUrl, createdAt, stats}`.

### 7a. Secret Santa (implemented Day 4 / P4.2)
- `santa.createRound` (internal, agent tool `startSecretSanta`): players = in-chat members (or the named ones; offline names refused), 3–50 players, `drawDerangement` with `crypto.getRandomValues`, exclusions as name pairs. An active round blocks a new draw unless `redraw: true` (old round → cancelled, its links die). Stores the round + one assignment per giver with a 24-char `revealToken`. Code enqueues the group announcement (dedupe `santa:<roundId>`), which never names anyone; the activity line has no names either.
- `santa.revealsForSender(senderHash)` (internal): used by the DM handler. A member DMs the line "santa"; same sender id → same `senderHash` → their own assignment(s) in active rounds of their groups. Reply: receiver name, budget, and the `/santa/<revealToken>` link. No DM space id is stored.
- `santa.reveal({revealToken})` (public): unchanged.

## 8. Tests (`convex-test` + vitest)
- `ingest` idempotency (same `photonMessageId` twice → 1 row).
- Board queries never include `senderHash` or `dmSpaceId` (snapshot keys check); no raw phone/email in any table (grep test on seeded data).
- `paused` group → agent never runs, no outbox rows except the single pause confirmation.
- `members.forget` removes memories/messages text and keeps balances correct (settle-up invariant still holds).
- Quiet hours: a price alert at 23:00 local is delivered at 08:00.
- `santa.reveal` with wrong token → null; no public query returns assignments.
- Wishlist surprise protection.
- Settle-up invariant property test (fast-check): random expenses → transfers clear balances exactly.
