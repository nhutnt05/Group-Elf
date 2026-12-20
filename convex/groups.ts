import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalMutation, type MutationCtx } from "./_generated/server";
import { randomToken } from "./lib/crypto";
import { boardLink } from "./lib/notices";

export const DEFAULT_APP_URL = "http://localhost:5173";

export function groupBoardLink(group: Doc<"groups">): string {
  return boardLink(env.PUBLIC_APP_URL ?? DEFAULT_APP_URL, group.shareToken);
}

/** Finds the group for a Photon chat, or creates it with the spec defaults (docs/02 §1). */
export async function upsertGroup(
  ctx: MutationCtx,
  photonSpaceId: string,
): Promise<{ group: Doc<"groups">; created: boolean }> {
  const existing = await ctx.db
    .query("groups")
    .withIndex("by_space", (q) => q.eq("photonSpaceId", photonSpaceId))
    .first();
  if (existing) return { group: existing, created: false };

  const id = await ctx.db.insert("groups", {
    photonSpaceId,
    name: "GroupElf group",
    currency: "USD",
    minorDigits: 2,
    shareToken: randomToken(), // 24 chars, unguessable
    locale: "en",
    channel: "imessage",
    timezone: "America/New_York",
    paused: false,
    quietStartHour: 22,
    quietEndHour: 8,
    isDemo: false,
    createdAt: Date.now(),
  });
  return { group: (await ctx.db.get("groups", id))!, created: true };
}

export async function setPaused(ctx: MutationCtx, groupId: Id<"groups">, paused: boolean): Promise<boolean> {
  const group = await ctx.db.get("groups", groupId);
  if (!group || group.paused === paused) return false;
  await ctx.db.patch("groups", groupId, { paused });
  await ctx.db.insert("activity", {
    groupId,
    icon: paused ? "⏸️" : "▶️",
    text: paused ? "GroupElf was paused" : "GroupElf is back",
    createdAt: Date.now(),
  });
  return true;
}

/** "@elf stop" (docs/02 §4.1). */
export const pause = internalMutation({
  args: { groupId: v.id("groups") },
  returns: v.boolean(),
  handler: async (ctx, { groupId }) => await setPaused(ctx, groupId, true),
});

/** "@elf start" (docs/02 §4.1). */
export const resume = internalMutation({
  args: { groupId: v.id("groups") },
  returns: v.boolean(),
  handler: async (ctx, { groupId }) => await setPaused(ctx, groupId, false),
});
