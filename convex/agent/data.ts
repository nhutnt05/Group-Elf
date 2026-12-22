// Database side of the agent (default runtime). process.ts (Node) calls these.
import { v } from "convex/values";
import { env, internalMutation, internalQuery } from "../_generated/server";
import { groupMembers } from "../activity";
import { enqueue } from "../outbox";

const RECENT = 8;

export const contextValidator = v.object({
  messageId: v.id("messages"),
  groupId: v.id("groups"),
  speakerId: v.id("members"),
  kind: v.union(v.literal("text"), v.literal("audio"), v.literal("image"), v.literal("other")),
  text: v.string(), // text or transcript ("" if neither yet)
  urls: v.array(v.string()),
  // Photon voice/attachment id + our line, for fetching the bytes (P3.1).
  attachment: v.optional(v.object({ id: v.string(), mimeType: v.string(), line: v.optional(v.string()) })),
  // Web chat voice notes are uploaded straight to Convex storage (P4.3).
  audioStorageId: v.optional(v.id("_storage")),
  group: v.object({ name: v.string(), currency: v.string(), minorDigits: v.number(), locale: v.union(v.literal("en"), v.literal("vi")), timezone: v.string() }),
  speaker: v.string(),
  members: v.array(v.object({ id: v.string(), displayName: v.string(), aliases: v.array(v.string()) })),
  recent: v.array(v.object({ speaker: v.string(), text: v.string() })),
  // AGENT_MODEL read here (default runtime) and handed to the Node action:
  // on dev, Node actions kept a stale value after `npx convex env set`.
  model: v.string(),
  // iMessage group chat id for the typing indicator; absent for the web chat.
  typingSpaceId: v.optional(v.string()),
});

/**
 * Takes a queued message for the agent (queued → processing) and returns the
 * context docs/03 §1.2 describes. Null if it was already taken, or the group
 * is paused — so a message is processed at most once.
 */
export const begin = internalMutation({
  args: { messageId: v.id("messages") },
  returns: v.union(v.null(), contextValidator),
  handler: async (ctx, { messageId }) => {
    const msg = await ctx.db.get("messages", messageId);
    if (!msg || msg.status !== "queued") return null;
    const group = await ctx.db.get("groups", msg.groupId);
    if (!group || group.paused) {
      await ctx.db.patch("messages", messageId, { status: "ignored" });
      return null;
    }
    await ctx.db.patch("messages", messageId, { status: "processing" });

    const members = await groupMembers(ctx, group._id);
    const names = new Map(members.map((m) => [m._id as string, m.displayName]));
    const earlier = await ctx.db
      .query("messages")
      .withIndex("by_group_time", (q) => q.eq("groupId", group._id).lte("createdAt", msg.createdAt))
      .order("desc")
      .take(RECENT + 1);
    const recent = earlier
      .filter((m) => m._id !== messageId && (m.transcript ?? m.text))
      .slice(0, RECENT)
      .reverse()
      .map((m) => ({ speaker: names.get(m.memberId) ?? "Someone", text: (m.transcript ?? m.text ?? "").slice(0, 300) }));

    return {
      messageId,
      groupId: group._id,
      speakerId: msg.memberId,
      kind: msg.kind,
      text: msg.transcript ?? msg.text ?? "",
      urls: msg.urls,
      attachment: msg.attachment,
      audioStorageId: msg.audioStorageId,
      group: { name: group.name, currency: group.currency, minorDigits: group.minorDigits, locale: group.locale, timezone: group.timezone },
      speaker: names.get(msg.memberId) ?? "Someone",
      members: members.map((m) => ({ id: m._id as string, displayName: m.displayName, aliases: m.aliases })),
      recent,
      model: env.AGENT_MODEL ?? "",
      typingSpaceId: group.channel === "imessage" ? group.photonSpaceId : undefined,
    };
  },
});

/** AGENT_MODEL as the default runtime sees it (Node actions may hold a stale value). */
export const agentModel = internalQuery({
  args: {},
  returns: v.union(v.string(), v.null()),
  handler: async () => env.AGENT_MODEL ?? null,
});

/** Stores a voice note's audio and/or transcript on its message (P3.1). */
export const saveVoice = internalMutation({
  args: { messageId: v.id("messages"), audioStorageId: v.optional(v.id("_storage")), transcript: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { messageId, audioStorageId, transcript }) => {
    const msg = await ctx.db.get("messages", messageId);
    if (!msg) {
      // The member was forgotten mid-run: don't keep their audio.
      if (audioStorageId) await ctx.storage.delete(audioStorageId);
      return null;
    }
    await ctx.db.patch("messages", messageId, {
      ...(audioStorageId ? { audioStorageId } : {}),
      ...(transcript !== undefined ? { transcript } : {}),
    });
    return null;
  },
});

/** Ends a run: final status, and the reply (if any) queued for the group chat. */
export const finish = internalMutation({
  args: {
    messageId: v.id("messages"),
    status: v.union(v.literal("done"), v.literal("ignored"), v.literal("failed")),
    reply: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { messageId, status, reply }) => {
    const msg = await ctx.db.get("messages", messageId);
    if (!msg) return null;
    await ctx.db.patch("messages", messageId, { status });
    const group = await ctx.db.get("groups", msg.groupId);
    // A "stop" that arrived while the agent was thinking wins: no reply.
    if (reply && group && !group.paused) {
      await enqueue(ctx, {
        group,
        target: { kind: "space", spaceId: group.photonSpaceId },
        text: reply,
        kind: "reply",
        dedupeKey: `reply:${messageId}`,
      });
    }
    return null;
  },
});
