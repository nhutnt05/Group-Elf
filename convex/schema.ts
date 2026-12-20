import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// Implements docs/02_CONVEX_BACKEND_SPEC.md §1 exactly. Change the spec in the
// same commit if you change this file.
export default defineSchema({
  groups: defineTable({
    photonSpaceId: v.string(),
    name: v.string(),
    currency: v.string(), // ISO 4217, default "USD" (also "VND")
    minorDigits: v.number(), // VND 0, USD 2
    shareToken: v.string(), // 24+ char random, for read-only board
    locale: v.union(v.literal("en"), v.literal("vi")),
    channel: v.union(v.literal("imessage"), v.literal("web")), // "web" = Try-it-now demo chat
    timezone: v.string(), // IANA, default "America/New_York"
    paused: v.boolean(), // set by "@elf stop", cleared by "@elf start"
    quietStartHour: v.number(), // default 22 — no proactive messages (price alerts, digests)
    quietEndHour: v.number(), // default 8
    welcomedAt: v.optional(v.number()), // privacy welcome notice sent
    isDemo: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_space", ["photonSpaceId"])
    .index("by_share", ["shareToken"]),

  members: defineTable({
    groupId: v.id("groups"),
    senderHash: v.string(), // HMAC-SHA256(photon sender id, SENDER_HASH_SECRET). Raw phone/email is NEVER stored
    displayName: v.string(),
    aliases: v.array(v.string()), // "mom", "grandma", "Emma"
    isBot: v.boolean(),
    joinedAt: v.number(),
  })
    // Spec index kept on purpose: lists the group in _creationTime order.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_group", ["groupId"])
    .index("by_group_sender", ["groupId", "senderHash"])
    .index("by_sender", ["senderHash"]), // "@elf forget me" sent in a DM forgets you in every group

  messages: defineTable({
    groupId: v.id("groups"),
    memberId: v.id("members"),
    photonMessageId: v.string(),
    kind: v.union(
      v.literal("text"),
      v.literal("audio"),
      v.literal("image"),
      v.literal("other"),
    ),
    text: v.optional(v.string()),
    audioStorageId: v.optional(v.id("_storage")),
    // Photon attachment/voice id + our line, to fetch the bytes later (webhooks carry no bytes)
    attachment: v.optional(v.object({ id: v.string(), mimeType: v.string(), line: v.optional(v.string()) })),
    transcript: v.optional(v.string()),
    urls: v.array(v.string()),
    isDm: v.boolean(),
    status: v.union(
      v.literal("queued"),
      v.literal("processing"),
      v.literal("done"),
      v.literal("ignored"),
      v.literal("failed"),
    ),
    createdAt: v.number(),
  })
    .index("by_photon_id", ["photonMessageId"])
    .index("by_group_time", ["groupId", "createdAt"])
    .index("by_member", ["memberId"]),

  // DM deliveries: only what idempotency needs. DM space ids contain phone
  // numbers, so they are never stored here (see outbox.target).
  dmEvents: defineTable({
    photonMessageId: v.string(),
    senderHash: v.string(),
    createdAt: v.number(),
  }).index("by_photon_id", ["photonMessageId"]),

  wishlistItems: defineTable({
    groupId: v.id("groups"),
    forMemberId: v.id("members"),
    addedByMemberId: v.id("members"),
    title: v.string(),
    notes: v.optional(v.string()), // size, color
    url: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    budgetMinor: v.optional(v.number()),
    priceMinor: v.optional(v.number()),
    inStock: v.optional(v.boolean()),
    claimedByMemberId: v.optional(v.id("members")),
    status: v.union(
      v.literal("open"),
      v.literal("claimed"),
      v.literal("bought"),
      v.literal("removed"),
    ),
    sourceMessageId: v.optional(v.id("messages")),
    createdAt: v.number(),
  })
    // Spec index kept on purpose: lists the group in _creationTime order.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_group", ["groupId"])
    .index("by_group_for", ["groupId", "forMemberId"]),

  priceWatches: defineTable({
    itemId: v.id("wishlistItems"),
    url: v.string(),
    lastPriceMinor: v.optional(v.number()),
    lowestPriceMinor: v.optional(v.number()),
    lastCheckedAt: v.optional(v.number()),
    lastInStock: v.optional(v.boolean()),
    // Price in the last drop alert: never alert twice for the same price (lib/priceRule).
    lastNotifiedPriceMinor: v.optional(v.number()),
    failures: v.optional(v.number()), // consecutive failed checks; 3 → active = false
    firecrawlMisses: v.optional(v.number()), // consecutive Firecrawl checks with no price
    needsBrowser: v.optional(v.boolean()), // 2 Firecrawl misses → go straight to Anchor
    active: v.boolean(),
  })
    .index("by_active", ["active"])
    .index("by_item", ["itemId"]),

  priceSnapshots: defineTable({
    watchId: v.id("priceWatches"),
    priceMinor: v.optional(v.number()),
    inStock: v.optional(v.boolean()),
    checkedAt: v.number(),
    // Who produced the price. "simulated" = demo.forcePriceCheck with a fake
    // price; the UI must label it "simulated price drop".
    source: v.optional(v.union(v.literal("firecrawl"), v.literal("anchor"), v.literal("simulated"))),
  }).index("by_watch", ["watchId", "checkedAt"]),

  expenses: defineTable({
    groupId: v.id("groups"),
    paidByMemberId: v.id("members"),
    amountMinor: v.number(),
    description: v.string(),
    splitAmong: v.array(v.id("members")), // empty = all non-bot members at creation time (resolved & stored)
    sourceMessageId: v.optional(v.id("messages")),
    deleted: v.boolean(),
    createdAt: v.number(),
  }).index("by_group", ["groupId"]),

  events: defineTable({
    groupId: v.id("groups"),
    title: v.string(),
    startsAt: v.number(), // epoch ms; group timezone stored on group later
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

  // NEVER exposed by public queries
  santaAssignments: defineTable({
    roundId: v.id("santaRounds"),
    giverId: v.id("members"),
    receiverId: v.id("members"),
    revealToken: v.string(),
  })
    .index("by_round", ["roundId"])
    .index("by_token", ["revealToken"]),

  // local mirror of Supermemory writes, for board + audit
  memories: defineTable({
    groupId: v.id("groups"),
    aboutMemberId: v.id("members"),
    fact: v.string(),
    supermemoryId: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_group_member", ["groupId", "aboutMemberId"]),

  outbox: defineTable({
    groupId: v.optional(v.id("groups")), // absent for DM replies
    // Where to send. A group chat GUID is stored as is; a DM space id contains
    // the phone number, so it is stored sealed (AES-GCM, lib/crypto.ts).
    target: v.union(
      v.object({ kind: v.literal("space"), spaceId: v.string() }),
      v.object({ kind: v.literal("dm"), sealed: v.string() }),
    ),
    text: v.string(),
    // reply = answer to a message (never deferred); proactive = price alerts,
    // digests (deferred in quiet hours); system = welcome/privacy/commands.
    kind: v.union(v.literal("reply"), v.literal("proactive"), v.literal("system")),
    status: v.union(
      v.literal("pending"),
      v.literal("sending"),
      v.literal("sent"),
      v.literal("failed"),
    ),
    attempts: v.number(),
    dedupeKey: v.string(),
    sendAfter: v.number(), // quiet hours and retry backoff
    lastError: v.optional(v.string()),
    sentAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_status_sendAfter", ["status", "sendAfter"])
    .index("by_dedupe", ["dedupeKey"])
    // The "Try it now" web chat reads the demo group's sent messages from here.
    .index("by_group_time", ["groupId", "createdAt"]),

  // suggestGifts results, so "@elf add 2" can add idea 2 (docs/03 §1.3).
  // Prices are from scraped pages (Firecrawl / Anchor), never from the model.
  giftIdeas: defineTable({
    groupId: v.id("groups"),
    forMemberId: v.id("members"),
    budgetMinor: v.optional(v.number()),
    ideas: v.array(
      v.object({
        title: v.string(),
        url: v.string(),
        priceMinor: v.number(),
        imageUrl: v.optional(v.string()),
        source: v.union(v.literal("firecrawl"), v.literal("anchor")),
      }),
    ),
    sourceMessageId: v.optional(v.id("messages")),
    createdAt: v.number(),
  }).index("by_group", ["groupId", "createdAt"]),

  // Treg "Family Wrapped" image
  wrappedCards: defineTable({
    groupId: v.id("groups"),
    storageId: v.id("_storage"),
    model: v.string(),
    stats: v.object({
      giftsClaimed: v.number(),
      giftsBought: v.number(),
      settledTransfers: v.number(),
      events: v.number(),
    }),
    createdAt: v.number(),
  }).index("by_group", ["groupId", "createdAt"]),

  // COULD: "@elf call grandma" (Photon voice)
  calls: defineTable({
    groupId: v.id("groups"),
    forMemberId: v.id("members"),
    requestedByMemberId: v.id("members"),
    status: v.union(
      v.literal("requested"),
      v.literal("calling"),
      v.literal("done"),
      v.literal("declined"),
      v.literal("failed"),
    ),
    consentGiven: v.boolean(),
    transcript: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_group", ["groupId"]),

  activity: defineTable({
    groupId: v.id("groups"),
    icon: v.string(), // emoji
    text: v.string(), // human sentence, no personal data
    createdAt: v.number(),
  }).index("by_group_time", ["groupId", "createdAt"]),

  agentRuns: defineTable({
    messageId: v.id("messages"),
    input: v.string(),
    toolCalls: v.array(
      v.object({ name: v.string(), args: v.string(), ok: v.boolean() }),
    ),
    reply: v.optional(v.string()),
    model: v.string(),
    latencyMs: v.number(),
    error: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_message", ["messageId"]),
});
