# 02 — Convex Backend Spec

Follow Convex best practices: validators on every function (`args` + `returns`), `internal*` functions for anything the agent or webhook calls, indexes for every query filter (no `.filter()` on large tables), actions never touch `ctx.db` directly.

## 1. Schema (`convex/schema.ts`)
```ts
groups: defineTable({
  photonSpaceId: v.string(),
  name: v.string(),
  currency: v.string(),            // ISO 4217, default "VND" or "USD"
  minorDigits: v.number(),         // VND 0, USD 2
  shareToken: v.string(),          // 24+ char random, for read-only board
  locale: v.union(v.literal("en"), v.literal("vi")),
  channel: v.union(v.literal("imessage"), v.literal("web")),   // "web" = Try-it-now demo chat
  timezone: v.string(),            // IANA, default "Asia/Ho_Chi_Minh"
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
  dmSpaceId: v.optional(v.string()), // Photon 1:1 space for private messages (Secret Santa); internal only
  displayName: v.string(),
  aliases: v.array(v.string()),    // "mom", "mẹ", "Linh"
  isBot: v.boolean(),
  joinedAt: v.number(),
}).index("by_group", ["groupId"]).index("by_group_sender", ["groupId", "senderHash"]),

messages: defineTable({
  groupId: v.id("groups"),
  memberId: v.id("members"),
  photonMessageId: v.string(),
  kind: v.union(v.literal("text"), v.literal("audio"), v.literal("image"), v.literal("other")),
  text: v.optional(v.string()),
  audioStorageId: v.optional(v.id("_storage")),
  transcript: v.optional(v.string()),
  urls: v.array(v.string()),
  isDm: v.boolean(),
  status: v.union(v.literal("queued"), v.literal("processing"), v.literal("done"),
                  v.literal("ignored"), v.literal("failed")),
  createdAt: v.number(),
}).index("by_photon_id", ["photonMessageId"]).index("by_group_time", ["groupId", "createdAt"]),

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
  active: v.boolean(),
}).index("by_active", ["active"]).index("by_item", ["itemId"]),

priceSnapshots: defineTable({
  watchId: v.id("priceWatches"),
  priceMinor: v.optional(v.number()),
  inStock: v.optional(v.boolean()),
  checkedAt: v.number(),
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
  groupId: v.id("groups"),
  photonSpaceId: v.string(),
  text: v.string(),
  status: v.union(v.literal("pending"), v.literal("sent"), v.literal("failed")),
  attempts: v.number(),
  dedupeKey: v.string(),
  createdAt: v.number(),
}).index("by_status", ["status"]).index("by_dedupe", ["dedupeKey"]),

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
  - Implemented rules (Day 1): one separator + exactly 3 digits = thousands (`1.200` → 1,200); otherwise decimal (`45,50`). With both `.` and `,`, the last one is the decimal mark. Multipliers `k/nghìn/ngàn`, `tr/triệu/củ/m`, `tỷ`; digits after a multiplier are decimals (`1tr2`, `2k5`). A currency marker (`# 02 — Convex Backend Spec

Follow Convex best practices: validators on every function (`args` + `returns`), `internal*` functions for anything the agent or webhook calls, indexes for every query filter (no `.filter()` on large tables), actions never touch `ctx.db` directly.

## 1. Schema (`convex/schema.ts`)
```ts
groups: defineTable({
  photonSpaceId: v.string(),
  name: v.string(),
  currency: v.string(),            // ISO 4217, default "VND" or "USD"
  minorDigits: v.number(),         // VND 0, USD 2
  shareToken: v.string(),          // 24+ char random, for read-only board
  locale: v.union(v.literal("en"), v.literal("vi")),
  channel: v.union(v.literal("imessage"), v.literal("web")),   // "web" = Try-it-now demo chat
  timezone: v.string(),            // IANA, default "Asia/Ho_Chi_Minh"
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
  dmSpaceId: v.optional(v.string()), // Photon 1:1 space for private messages (Secret Santa); internal only
  displayName: v.string(),
  aliases: v.array(v.string()),    // "mom", "mẹ", "Linh"
  isBot: v.boolean(),
  joinedAt: v.number(),
}).index("by_group", ["groupId"]).index("by_group_sender", ["groupId", "senderHash"]),

messages: defineTable({
  groupId: v.id("groups"),
  memberId: v.id("members"),
  photonMessageId: v.string(),
  kind: v.union(v.literal("text"), v.literal("audio"), v.literal("image"), v.literal("other")),
  text: v.optional(v.string()),
  audioStorageId: v.optional(v.id("_storage")),
  transcript: v.optional(v.string()),
  urls: v.array(v.string()),
  isDm: v.boolean(),
  status: v.union(v.literal("queued"), v.literal("processing"), v.literal("done"),
                  v.literal("ignored"), v.literal("failed")),
  createdAt: v.number(),
}).index("by_photon_id", ["photonMessageId"]).index("by_group_time", ["groupId", "createdAt"]),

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
  active: v.boolean(),
}).index("by_active", ["active"]).index("by_item", ["itemId"]),

priceSnapshots: defineTable({
  watchId: v.id("priceWatches"),
  priceMinor: v.optional(v.number()),
  inStock: v.optional(v.boolean()),
  checkedAt: v.number(),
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
  groupId: v.id("groups"),
  photonSpaceId: v.string(),
  text: v.string(),
  status: v.union(v.literal("pending"), v.literal("sent"), v.literal("failed")),
  attempts: v.number(),
  dedupeKey: v.string(),
  createdAt: v.number(),
}).index("by_status", ["status"]).index("by_dedupe", ["dedupeKey"]),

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
, `€`, `đ`, `bucks`, …) that differs from the group currency → `null`. More precision than the currency allows (`45.5` đồng) → `null`. Zero → `null`. Filler words like `under`, `tầm`, `dưới` are ignored.
- `formatAmount(minor, currency, locale)`.
### `settle.ts`
- `computeBalances(expenses, memberIds) → Map<memberId, netMinor>`; split with **largest-remainder** so sum is exact (remainder assigned deterministically by sorted memberId).
- `settleUp(balances) → Array<{from, to, amountMinor}>` greedy max-creditor/max-debtor; deterministic tie-break by id. Invariant: sum of transfers clears all balances.
### `santa.ts`
- `drawDerangement(ids, exclusions, rng) → Map<giver, receiver>`; no self-assignment, honors exclusion pairs (unordered: `[a, b]` blocks a→b and b→a), retries up to 1000 then throws `SantaImpossible`. RNG injectable for tests; production uses `crypto.getRandomValues`.
### `priceRule.ts`
- `shouldNotify(prev, next, lastNotifiedPriceMinor?)` → `"back_in_stock"` if `false→true` (checked first), else `"drop"` if price fell ≥ 5% **and** ≥ 1 minor unit and is still in stock, else `null`. Never notify twice for the same price: pass the price of the last alert; a new drop must go below it (store it on `priceWatches` in P3.2).
### `text.ts`
- `extractUrls`, `mentionsElf` (`elf`, `@elf`, `groupelf`, `yêu tinh` case-insensitive), `truncateReply(280)`.

## 3. Public queries (board) — all take `shareToken`, return no phone ids
| Function | Returns |
|---|---|
| `board.getGroup({shareToken})` | name, currency, member display names + ids |
| `board.wishlists({shareToken, viewerMemberId?})` | items grouped by recipient; if `viewerMemberId` equals recipient, hide `claimedByMemberId` and show claimed items as open (surprise protection) |
| `board.balances({shareToken})` | expenses list, per-member net, settle-up transfers |
| `board.events({shareToken})` | upcoming events |
| `board.activity({shareToken, limit})` | latest feed items |
| `board.priceHistory({shareToken, itemId})` | snapshots for sparkline |
| `santa.reveal({revealToken})` | receiver display name + budget only |

## 4. Internal mutations (called by agent tools)
`wishlist.add`, `wishlist.claim`, `wishlist.markBought`, `wishlist.attachScrape`, `expenses.add`, `expenses.undoLast`, `events.add`, `santa.createRound`, `memories.add`, `outbox.enqueue` (dedupe by key), `activity.log`, `messages.setStatus`, `agentRuns.insert`.

Every mutation that changes the board also writes one `activity` row.

### 4.1 Safety & privacy mutations (handled in code BEFORE the agent runs — no LLM involved)
| Command (EN / VI) | Mutation | Effect |
|---|---|---|
| `@elf stop` / `@elf dừng` | `groups.pause` | `paused = true`; bot replies once "Paused. Say @elf start to wake me." then stays silent (still ingests nothing new) |
| `@elf start` / `@elf bật` | `groups.resume` | `paused = false` |
| `@elf forget me` / `@elf xoá tôi` | `members.forget` | deletes that member's wishlist items they added *for themselves*, their memories (local + Supermemory), their messages' text/transcripts/audio; anonymises the member to "Former member"; keeps expense amounts (needed for others' balances) with payer shown as "Former member" |
| `@elf privacy` | — | re-sends the privacy notice |
- **Welcome notice** on first message in a new group (sets `welcomedAt`): what GroupElf stores (names, wishlist, expenses, events, short facts), what it never stores (phone numbers, other chats), and the commands above.
- **Quiet hours:** `outbox` jobs of type `proactive` (price alerts, digests) scheduled during `quietStartHour–quietEndHour` (group timezone) are deferred to `quietEndHour`. Direct replies are never deferred.
- `SENDER_HASH_SECRET` is a Convex env var; rotate = re-identify on next message.

## 5. HTTP (`convex/http.ts`)
- `POST /photon/webhook` — verify signature per Photon "verifying signatures" doc (raw body, timestamp freshness ≤ 5 min, HMAC, constant-time compare). Map payload → `messages.ingest`. Return 200 fast.
- `GET /health` — `{ ok: true, time }`.

## 6. Crons (`convex/crons.ts`)
- `priceWatch.run` every 6 h (demo: callable manually via `demo.forcePriceCheck`).
- `outbox.retry` every 1 min for `pending` older than 30 s.

## 7. Demo helpers (`convex/demo.ts`, internal + guarded by `isDemo`)
- `demo.seed` — creates "Nguyen Family 🎄" group with 5 members, 4 wishlist items, 3 expenses, 1 event.
- `demo.reset` — deletes only `isDemo` group data.
- `demo.forcePriceCheck({itemId, fakePriceMinor?})` — runs the watcher; with `fakePriceMinor` simulates a drop (UI must label "simulated" when used).

## 8. Tests (`convex-test` + vitest)
- `ingest` idempotency (same `photonMessageId` twice → 1 row).
- Board queries never include `senderHash` or `dmSpaceId` (snapshot keys check); no raw phone/email in any table (grep test on seeded data).
- `paused` group → agent never runs, no outbox rows except the single pause confirmation.
- `members.forget` removes memories/messages text and keeps balances correct (settle-up invariant still holds).
- Quiet hours: a price alert at 23:00 local is delivered at 08:00.
- `santa.reveal` with wrong token → null; no public query returns assignments.
- Wishlist surprise protection.
- Settle-up invariant property test (fast-check): random expenses → transfers clear balances exactly.
