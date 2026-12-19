// Inbound group messages (docs/01 §3, docs/02 §4–4.1). Called by the Photon
// webhook after the signature check, BEFORE it answers 200, so an
// acknowledged message is always stored. The sender arrives already hashed.
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { groupBoardLink, setPaused, upsertGroup } from "./groups";
import { forgetMember, upsertMember } from "./members";
import { FORGOT_NOTICE, PAUSED_NOTICE, RESUMED_NOTICE, privacyNotice, welcomeNotice } from "./lib/notices";
import { type Command, parseCommand } from "./lib/text";
import { enqueue } from "./outbox";

export const messageKindValidator = v.union(v.literal("text"), v.literal("audio"), v.literal("image"), v.literal("other"));

const statusValidator = v.union(
  v.literal("duplicate"),
  v.literal("paused"),
  v.literal("command"),
  v.literal("queued"),
);

async function replyInGroup(ctx: MutationCtx, group: Doc<"groups">, text: string, dedupeKey: string) {
  await enqueue(ctx, { group, target: { kind: "space", spaceId: group.photonSpaceId }, text, kind: "system", dedupeKey });
}

async function runCommand(
  ctx: MutationCtx,
  group: Doc<"groups">,
  member: Doc<"members">,
  command: Command,
  photonMessageId: string,
) {
  const key = `cmd:${photonMessageId}`;
  switch (command) {
    case "stop":
      if (await setPaused(ctx, group._id, true)) await replyInGroup(ctx, group, PAUSED_NOTICE, key);
      return;
    case "start":
      if (await setPaused(ctx, group._id, false)) await replyInGroup(ctx, group, RESUMED_NOTICE, key);
      return;
    case "forget":
      if (await forgetMember(ctx, member._id)) await replyInGroup(ctx, group, FORGOT_NOTICE, key);
      return;
    case "privacy":
      await replyInGroup(ctx, group, privacyNotice(groupBoardLink(group)), key);
      return;
  }
}

export const ingest = internalMutation({
  args: {
    photonSpaceId: v.string(),
    photonMessageId: v.string(),
    senderHash: v.string(),
    kind: messageKindValidator,
    text: v.optional(v.string()),
    urls: v.array(v.string()),
    attachment: v.optional(v.object({ id: v.string(), mimeType: v.string(), line: v.optional(v.string()) })),
  },
  returns: v.object({ status: statusValidator }),
  handler: async (ctx, args) => {
    // 1. Idempotent on the Photon message id (deliveries are at-least-once).
    const seen = await ctx.db
      .query("messages")
      .withIndex("by_photon_id", (q) => q.eq("photonMessageId", args.photonMessageId))
      .first();
    if (seen) return { status: "duplicate" as const };

    // 2. Group, created on its first message with a welcome + board link.
    const { group, created } = await upsertGroup(ctx, args.photonSpaceId);
    if (created) {
      await replyInGroup(ctx, group, welcomeNotice(groupBoardLink(group)), `welcome:${group._id}`);
      await ctx.db.patch("groups", group._id, { welcomedAt: Date.now() });
      await ctx.db.insert("activity", { groupId: group._id, icon: "👋", text: "GroupElf joined the chat", createdAt: Date.now() });
    }

    // 3. Safety commands run in code, before any agent (docs/02 §4.1).
    const command = args.text ? parseCommand(args.text, { requireMention: true }) : null;

    // 4. A paused group ingests nothing new: only start, forget me and privacy work.
    if (group.paused && command !== "start" && command !== "forget" && command !== "privacy") {
      return { status: "paused" as const };
    }

    const member = await upsertMember(ctx, group._id, args.senderHash);
    const now = Date.now();

    if (command) {
      // Stored without text, so a redelivery is recognised as a duplicate.
      await ctx.db.insert("messages", {
        groupId: group._id,
        memberId: member._id,
        photonMessageId: args.photonMessageId,
        kind: "text",
        urls: [],
        isDm: false,
        status: "done",
        createdAt: now,
      });
      await runCommand(ctx, group, member, command, args.photonMessageId);
      return { status: "command" as const };
    }

    const messageId = await ctx.db.insert("messages", {
      groupId: group._id,
      memberId: member._id,
      photonMessageId: args.photonMessageId,
      kind: args.kind,
      text: args.text,
      urls: args.urls,
      attachment: args.attachment,
      isDm: false,
      status: "queued",
      createdAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.agent.process.run, { messageId });
    return { status: "queued" as const };
  },
});

export const setStatus = internalMutation({
  args: {
    messageId: v.id("messages"),
    status: v.union(v.literal("processing"), v.literal("done"), v.literal("ignored"), v.literal("failed")),
  },
  returns: v.null(),
  handler: async (ctx, { messageId, status }) => {
    await ctx.db.patch("messages", messageId, { status });
    return null;
  },
});
