// Outbox (docs/01 §4, docs/02 §6): every message GroupElf sends goes through
// here, so retries, dedupe and quiet hours live in one place. The actual send
// is `internal.outboxSend.send` (a Node action).
import { v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { deferForQuietHours } from "./lib/quietHours";

export const MAX_ATTEMPTS = 3;
export const RETRY_AFTER_MS = 30_000; // cron picks up pending rows this late
const BATCH = 25;

export const targetValidator = v.union(
  v.object({ kind: v.literal("space"), spaceId: v.string() }),
  v.object({ kind: v.literal("dm"), sealed: v.string() }),
);
export const outboxKindValidator = v.union(v.literal("reply"), v.literal("proactive"), v.literal("system"));
export type OutboxTarget = Infer<typeof targetValidator>;
export type OutboxKind = Infer<typeof outboxKindValidator>;

export function backoffMs(attempts: number): number {
  return 30_000 * 4 ** Math.max(0, attempts - 1); // 30 s, 2 min, 8 min
}

/**
 * Queues one message. Returns null when `dedupeKey` was already used, so the
 * same logical message is never sent twice (webhook redeliveries, retries).
 * Proactive messages inside the group's quiet hours wait until they end.
 */
export async function enqueue(
  ctx: MutationCtx,
  args: {
    group?: Doc<"groups">;
    target: OutboxTarget;
    text: string;
    kind: OutboxKind;
    dedupeKey: string;
  },
): Promise<Id<"outbox"> | null> {
  const existing = await ctx.db
    .query("outbox")
    .withIndex("by_dedupe", (q) => q.eq("dedupeKey", args.dedupeKey))
    .first();
  if (existing) return null;

  const now = Date.now();
  const { group } = args;
  const sendAfter =
    args.kind === "proactive" && group
      ? deferForQuietHours(now, group.timezone, group.quietStartHour, group.quietEndHour)
      : now;

  const id = await ctx.db.insert("outbox", {
    groupId: group?._id,
    target: args.target,
    text: args.text,
    kind: args.kind,
    status: "pending",
    attempts: 0,
    dedupeKey: args.dedupeKey,
    sendAfter,
    createdAt: now,
  });
  await ctx.scheduler.runAt(sendAfter, internal.outboxSend.send, { outboxId: id });
  return id;
}

/** Internal entry point for actions (agent replies, price alerts). */
export const enqueueMessage = internalMutation({
  args: {
    groupId: v.optional(v.id("groups")),
    target: targetValidator,
    text: v.string(),
    kind: outboxKindValidator,
    dedupeKey: v.string(),
  },
  returns: v.union(v.id("outbox"), v.null()),
  handler: async (ctx, { groupId, ...rest }) => {
    const group = groupId ? ((await ctx.db.get("groups", groupId)) ?? undefined) : undefined;
    return await enqueue(ctx, { group, ...rest });
  },
});

/**
 * Takes a row for sending: pending and due → sending, attempts + 1.
 * Returns null if someone else took it, it was sent, or it isn't due yet,
 * which is what makes double sends impossible.
 */
export const claim = internalMutation({
  args: { outboxId: v.id("outbox") },
  returns: v.union(
    v.null(),
    v.object({ target: targetValidator, text: v.string(), attempts: v.number(), web: v.boolean() }),
  ),
  handler: async (ctx, { outboxId }) => {
    const row = await ctx.db.get("outbox", outboxId);
    if (!row || row.status !== "pending" || row.sendAfter > Date.now()) return null;
    const attempts = row.attempts + 1;
    await ctx.db.patch("outbox", outboxId, { status: "sending", attempts });
    // A "web" group (the Try-it-now demo chat) has no Photon space: the web
    // chat shows sent outbox rows itself, so "sending" there is just "sent".
    const group = row.groupId ? await ctx.db.get("groups", row.groupId) : null;
    const web = group?.channel === "web" && row.target.kind === "space";
    return { target: row.target, text: row.text, attempts, web };
  },
});

export const markResult = internalMutation({
  args: { outboxId: v.id("outbox"), ok: v.boolean(), error: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { outboxId, ok, error }) => {
    const row = await ctx.db.get("outbox", outboxId);
    if (!row || row.status !== "sending") return null;
    const now = Date.now();
    if (ok) {
      await ctx.db.patch("outbox", outboxId, { status: "sent", sentAt: now, lastError: undefined });
    } else if (row.attempts >= MAX_ATTEMPTS) {
      await ctx.db.patch("outbox", outboxId, { status: "failed", lastError: error });
    } else {
      const sendAfter = now + backoffMs(row.attempts);
      await ctx.db.patch("outbox", outboxId, { status: "pending", sendAfter, lastError: error });
      await ctx.scheduler.runAt(sendAfter, internal.outboxSend.send, { outboxId });
    }
    return null;
  },
});

/** Cron, every minute: re-schedule pending rows that are 30 s overdue. */
export const retry = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const due = await ctx.db
      .query("outbox")
      .withIndex("by_status_sendAfter", (q) => q.eq("status", "pending").lte("sendAfter", Date.now() - RETRY_AFTER_MS))
      .take(BATCH);
    for (const row of due) {
      await ctx.scheduler.runAfter(0, internal.outboxSend.send, { outboxId: row._id });
    }
    return due.length;
  },
});
