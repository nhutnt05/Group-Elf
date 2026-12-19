// Board feed (docs/02 §4): every mutation that changes the board writes one row.
// Text is shown on the public board: display names only, never ids or hashes.
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { type MemberRef } from "./lib/members";

export const VOICE_BADGE = "🎙️";

/**
 * Writes one feed row. With `sourceMessageId`, a row created from a voice
 * note starts with 🎙️ (docs/03 §3) — the board shows where it came from.
 */
export async function logActivity(
  ctx: MutationCtx,
  groupId: Id<"groups">,
  icon: string,
  text: string,
  sourceMessageId?: Id<"messages">,
): Promise<void> {
  const source = sourceMessageId ? await ctx.db.get("messages", sourceMessageId) : null;
  const line = source?.kind === "audio" ? `${VOICE_BADGE} ${text}` : text;
  await ctx.db.insert("activity", { groupId, icon, text: line.slice(0, 200), createdAt: Date.now() });
}

export const log = internalMutation({
  args: { groupId: v.id("groups"), icon: v.string(), text: v.string() },
  returns: v.null(),
  handler: async (ctx, { groupId, icon, text }) => {
    await logActivity(ctx, groupId, icon, text);
    return null;
  },
});

const MAX_MEMBERS = 200;

/** Non-bot members of a group, in join order. */
export async function groupMembers(ctx: QueryCtx, groupId: Id<"groups">): Promise<Doc<"members">[]> {
  const all = await ctx.db
    .query("members")
    .withIndex("by_group", (q) => q.eq("groupId", groupId))
    .take(MAX_MEMBERS);
  return all.filter((m) => !m.isBot);
}

/**
 * People actually in the chat: not offline (named on the board only, e.g.
 * grandma's wishlist) and not forgotten. "Split among everyone" means these.
 */
export function inChat(m: Doc<"members">): boolean {
  return !m.isBot && !m.senderHash.startsWith("offline:") && !m.senderHash.startsWith("forgotten:");
}

export function toRefs(members: readonly Doc<"members">[]): MemberRef[] {
  return members.map((m) => ({ id: m._id, displayName: m.displayName, aliases: m.aliases }));
}

/** Result every agent tool returns: `message` is what the model may repeat (numbers formatted by code). */
export const toolResultValidator = v.object({ ok: v.boolean(), message: v.string() });
export type ToolResult = { ok: boolean; message: string };
export const ok = (message: string): ToolResult => ({ ok: true, message });
export const fail = (message: string): ToolResult => ({ ok: false, message });
