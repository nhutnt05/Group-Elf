// "Try it now" web chat (docs/08 A1, docs/04 §1): judges can't join our
// iMessage group, so the landing page has a pretend group chat for the demo
// group. Messages take the SAME path as iMessage ones: ingestGroupMessage →
// agent.process → outbox; the outbox marks web-channel rows sent instead of
// calling Photon (outboxSend), and `feed` below shows them.
//
// Public, but narrow: only the demo group (`shareToken: "demo"`), only its
// pretend members (`senderHash: "demo:<n>"`), rate-limited per browser and
// overall. Everything typed here is public and wiped by the hourly reset.
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { ingestGroupMessage } from "./messages";
import { rateLimiter } from "./rateLimits";
import { extractUrls } from "./lib/text";

export const DEMO_SHARE_TOKEN = "demo";
export const MAX_TEXT = 500;
export const MAX_AUDIO_BYTES = 2_000_000; // ~60 s of opus; the recorder stops at 30 s
const FEED = 40;

const CLIENT_ID = /^[A-Za-z0-9_-]{16,64}$/;

async function demoGroup(ctx: QueryCtx): Promise<Doc<"groups"> | null> {
  const group = await ctx.db
    .query("groups")
    .withIndex("by_share", (q) => q.eq("shareToken", DEMO_SHARE_TOKEN))
    .first();
  return group?.isDemo && group.channel === "web" ? group : null;
}

const isPretend = (m: Doc<"members">) => m.senderHash.startsWith("demo:") && !m.isBot;

const failure = v.object({
  ok: v.literal(false),
  reason: v.string(),
  retryAfter: v.optional(v.number()),
});

const RESETTING = "The demo is being reset. Try again in a minute.";
const TOO_FAST = "That's a lot of messages! The demo allows 20 per 10 minutes per browser.";
const BUSY = "The demo is very busy right now. Try again in a few minutes.";

/** Upload URL for one browser-recorded voice note. */
export const generateUploadUrl = mutation({
  args: { clientId: v.string() },
  returns: v.union(v.object({ ok: v.literal(true), url: v.string() }), failure),
  handler: async (ctx, { clientId }) => {
    if (!CLIENT_ID.test(clientId)) return { ok: false as const, reason: "Bad client id." };
    if (!(await demoGroup(ctx))) return { ok: false as const, reason: RESETTING };
    const limit = await rateLimiter.limit(ctx, "webUpload", { key: clientId });
    if (!limit.ok) return { ok: false as const, reason: TOO_FAST, retryAfter: limit.retryAfter };
    return { ok: true as const, url: await ctx.storage.generateUploadUrl() };
  },
});

/**
 * One chat line from the web demo, as one of the pretend members. Text, or a
 * voice note already uploaded to storage (transcribed by AssemblyAI in the
 * agent run, exactly like an iMessage voice note).
 */
export const send = mutation({
  args: {
    clientId: v.string(),
    clientMessageId: v.string(),
    memberId: v.string(),
    text: v.optional(v.string()),
    audioStorageId: v.optional(v.id("_storage")),
  },
  returns: v.union(v.object({ ok: v.literal(true), status: v.string() }), failure),
  handler: async (ctx, args) => {
    const drop = async (reason: string, retryAfter?: number) => {
      if (args.audioStorageId) await ctx.storage.delete(args.audioStorageId);
      return { ok: false as const, reason, retryAfter };
    };
    if (!CLIENT_ID.test(args.clientId) || !CLIENT_ID.test(args.clientMessageId)) return await drop("Bad client id.");
    const group = await demoGroup(ctx);
    if (!group) return await drop(RESETTING);

    const memberId = ctx.db.normalizeId("members", args.memberId);
    const member = memberId ? await ctx.db.get("members", memberId) : null;
    if (!member || member.groupId !== group._id || !isPretend(member)) return await drop("Pick who you are first.");

    const text = args.text?.trim().slice(0, MAX_TEXT) || undefined;
    if (!text && !args.audioStorageId) return await drop("Type a message or hold the mic to talk.");
    if (args.audioStorageId) {
      const file = await ctx.db.system.get("_storage", args.audioStorageId);
      if (!file) return await drop("The recording didn't upload. Try again.");
      if (file.size > MAX_AUDIO_BYTES || !(file.contentType ?? "").startsWith("audio/")) {
        return await drop("That recording is too long. Keep it under 30 seconds.");
      }
    }

    const mine = await rateLimiter.limit(ctx, "webMessage", { key: args.clientId });
    if (!mine.ok) return await drop(TOO_FAST, mine.retryAfter);
    const all = await rateLimiter.limit(ctx, "webAll");
    if (!all.ok) return await drop(BUSY, all.retryAfter);

    const audio = !text && args.audioStorageId;
    const { status } = await ingestGroupMessage(ctx, {
      photonSpaceId: group.photonSpaceId,
      photonMessageId: `web:${args.clientMessageId}`,
      senderHash: member.senderHash,
      kind: audio ? "audio" : "text",
      text,
      urls: text ? extractUrls(text) : [],
      audioStorageId: audio ? args.audioStorageId : undefined,
    });
    // Typed text wins over a stray recording; a duplicate keeps nothing new.
    if (args.audioStorageId && (!audio || status !== "queued")) await ctx.storage.delete(args.audioStorageId);
    return { ok: true as const, status };
  },
});

const entryValidator = v.object({
  id: v.string(),
  at: v.number(),
  from: v.union(v.literal("member"), v.literal("elf")),
  memberId: v.optional(v.string()),
  name: v.string(),
  text: v.string(),
  voice: v.boolean(),
  pending: v.boolean(), // the elf hasn't finished with this message yet
});

/**
 * The demo chat: pretend members' messages and GroupElf's sent replies, oldest
 * first. Display names only; no sender hashes, no Santa results (those are
 * only ever in DM replies, which a web group doesn't have).
 */
export const feed = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      groupName: v.string(),
      people: v.array(v.object({ id: v.string(), name: v.string() })),
      entries: v.array(entryValidator),
      paused: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const group = await demoGroup(ctx);
    if (!group) return null;
    const members = await ctx.db
      .query("members")
      .withIndex("by_group", (q) => q.eq("groupId", group._id))
      .collect();
    const names = new Map<Id<"members">, string>(members.map((m) => [m._id, m.displayName]));

    const messages = await ctx.db
      .query("messages")
      .withIndex("by_group_time", (q) => q.eq("groupId", group._id))
      .order("desc")
      .take(FEED);
    const sent = await ctx.db
      .query("outbox")
      .withIndex("by_group_time", (q) => q.eq("groupId", group._id))
      .order("desc")
      .take(FEED);

    const entries = [
      ...messages.flatMap((m) => {
        const text = m.transcript ?? m.text;
        if (!text && m.kind !== "audio") return []; // commands are stored without text
        return [
          {
            id: m._id as string,
            at: m.createdAt,
            from: "member" as const,
            memberId: m.memberId as string,
            name: names.get(m.memberId) ?? "Someone",
            text: text ?? "🎙️ Voice note",
            voice: m.kind === "audio",
            pending: m.status === "queued" || m.status === "processing",
          },
        ];
      }),
      ...sent
        .filter((o) => o.status === "sent" && o.target.kind === "space")
        .map((o) => ({
          id: o._id as string,
          at: o.sentAt ?? o.createdAt,
          from: "elf" as const,
          name: "GroupElf",
          text: o.text,
          voice: false,
          pending: false,
        })),
    ]
      .sort((a, b) => a.at - b.at)
      .slice(-FEED);

    return {
      groupName: group.name,
      // Three pretend people to pick from (docs/08 A1).
      people: members.filter(isPretend).slice(0, 3).map((m) => ({ id: m._id as string, name: m.displayName })),
      entries,
      paused: group.paused,
    };
  },
});
