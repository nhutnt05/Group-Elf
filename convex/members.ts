import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { randomToken } from "./lib/crypto";

export const FORMER_MEMBER = "Former member";
const MAX_MEMBERS = 200;

/**
 * Finds a member by (group, senderHash) or adds one. Photon sends no names,
 * so a new member is "Member N" until they tell GroupElf their name.
 */
export async function upsertMember(
  ctx: MutationCtx,
  groupId: Id<"groups">,
  senderHash: string,
): Promise<Doc<"members">> {
  const existing = await ctx.db
    .query("members")
    .withIndex("by_group_sender", (q) => q.eq("groupId", groupId).eq("senderHash", senderHash))
    .first();
  if (existing) return existing;

  const others = await ctx.db
    .query("members")
    .withIndex("by_group", (q) => q.eq("groupId", groupId))
    .take(MAX_MEMBERS);
  const humans = others.filter((m) => !m.isBot && !m.senderHash.startsWith("offline:")).length;
  const id = await ctx.db.insert("members", {
    groupId,
    senderHash,
    displayName: `Member ${humans + 1}`,
    aliases: [],
    isBot: false,
    joinedAt: Date.now(),
  });
  return (await ctx.db.get("members", id))!;
}

/**
 * "@elf forget me" (docs/02 §4.1). Deletes what the member said and what was
 * about them; keeps expense amounts so everyone else's balances stay right,
 * with the payer shown as "Former member". The member's senderHash is
 * replaced, so a later message from the same phone starts a fresh member.
 * Their facts in Supermemory are deleted by a scheduled Node action
 * (adapters/supermemory.forgetFacts: the member's whole namespace).
 */
export async function forgetMember(ctx: MutationCtx, memberId: Id<"members">): Promise<boolean> {
  const member = await ctx.db.get("members", memberId);
  if (!member || member.senderHash.startsWith("forgotten:")) return false;
  const { groupId } = member;

  // Wishlist items they added for themselves (+ their price watches).
  const ownItems = await ctx.db
    .query("wishlistItems")
    .withIndex("by_group_for", (q) => q.eq("groupId", groupId).eq("forMemberId", memberId))
    .collect();
  for (const item of ownItems) {
    if (item.addedByMemberId !== memberId) continue;
    const watches = await ctx.db.query("priceWatches").withIndex("by_item", (q) => q.eq("itemId", item._id)).collect();
    for (const w of watches) {
      const snaps = await ctx.db.query("priceSnapshots").withIndex("by_watch", (q) => q.eq("watchId", w._id)).collect();
      for (const s of snaps) await ctx.db.delete("priceSnapshots", s._id);
      await ctx.db.delete("priceWatches", w._id);
    }
    await ctx.db.delete("wishlistItems", item._id);
  }

  // Facts about them.
  const memories = await ctx.db
    .query("memories")
    .withIndex("by_group_member", (q) => q.eq("groupId", groupId).eq("aboutMemberId", memberId))
    .collect();
  for (const m of memories) await ctx.db.delete("memories", m._id);
  await ctx.scheduler.runAfter(0, internal.adapters.supermemory.forgetFacts, { groupId, memberId });
  // Gift ideas picked for them (built from those facts).
  const ideas = await ctx.db.query("giftIdeas").withIndex("by_group", (q) => q.eq("groupId", groupId)).collect();
  for (const g of ideas) if (g.forMemberId === memberId) await ctx.db.delete("giftIdeas", g._id);

  // What they said: text, transcripts, links, audio — and the agent's copy of it.
  const messages = await ctx.db.query("messages").withIndex("by_member", (q) => q.eq("memberId", memberId)).collect();
  for (const msg of messages) {
    if (msg.audioStorageId) await ctx.storage.delete(msg.audioStorageId);
    await ctx.db.patch("messages", msg._id, {
      text: undefined,
      transcript: undefined,
      urls: [],
      audioStorageId: undefined,
      attachment: undefined,
    });
    const runs = await ctx.db.query("agentRuns").withIndex("by_message", (q) => q.eq("messageId", msg._id)).collect();
    for (const run of runs) await ctx.db.patch("agentRuns", run._id, { input: "[forgotten]", reply: undefined, toolCalls: [] });
  }

  await ctx.db.patch("members", memberId, {
    displayName: FORMER_MEMBER,
    aliases: [],
    senderHash: `forgotten:${randomToken()}`,
  });
  await ctx.db.insert("activity", { groupId, icon: "🧹", text: "A member asked GroupElf to forget them", createdAt: Date.now() });
  return true;
}

export const forget = internalMutation({
  args: { memberId: v.id("members") },
  returns: v.boolean(),
  handler: async (ctx, { memberId }) => await forgetMember(ctx, memberId),
});
