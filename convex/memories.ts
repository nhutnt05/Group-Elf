// Facts about members, database side (docs/03 §5). The local `memories`
// table is the source of truth for the board, wish warnings and "forget me";
// Supermemory (adapters/supermemory.ts, Node) mirrors each fact for recall.
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { groupMembers, logActivity, toRefs } from "./activity";
import { cleanFact, MAX_FACTS, sameFact } from "./lib/facts";
import { resolveMember } from "./lib/members";

type Who = { ok: false; message: string } | { ok: true; member: Doc<"members"> };

async function whoIs(ctx: QueryCtx, groupId: Id<"groups">, speakerId: Id<"members">, name: string): Promise<Who> {
  if (!name.trim()) return { ok: false, message: "Who is this about? Ask." };
  const members = await groupMembers(ctx, groupId);
  const found = resolveMember(name, toRefs(members), speakerId);
  if (found.kind === "ambiguous") return { ok: false, message: `More than one member is called "${name}". Ask which one.` };
  const member = found.kind === "found" ? members.find((m) => m._id === found.id) : undefined;
  if (!member) return { ok: false, message: `I don't know who "${name}" is in this group. Ask who they mean.` };
  return { ok: true, member };
}

async function localFacts(ctx: QueryCtx, groupId: Id<"groups">, memberId: Id<"members">): Promise<Doc<"memories">[]> {
  return await ctx.db
    .query("memories")
    .withIndex("by_group_member", (q) => q.eq("groupId", groupId).eq("aboutMemberId", memberId))
    .order("desc")
    .take(MAX_FACTS);
}

/** rememberFact: stores one fact about a member. The Node side then mirrors it to Supermemory. */
export const remember = internalMutation({
  args: {
    groupId: v.id("groups"),
    speakerId: v.id("members"),
    aboutMember: v.string(),
    fact: v.string(),
    sourceMessageId: v.optional(v.id("messages")),
  },
  returns: v.union(
    v.object({ ok: v.literal(false), message: v.string() }),
    v.object({ ok: v.literal(true), message: v.string(), memoryId: v.optional(v.id("memories")), memberId: v.id("members") }),
  ),
  handler: async (ctx, args) => {
    const fact = cleanFact(args.fact);
    if (!fact) return { ok: false as const, message: "What should I remember? Ask." };
    const who = await whoIs(ctx, args.groupId, args.speakerId, args.aboutMember);
    if (!who.ok) return who;
    const { member } = who;
    const known = await localFacts(ctx, args.groupId, member._id);
    if (known.some((m) => sameFact(m.fact, fact))) {
      return { ok: true as const, message: `Already noted for ${member.displayName}.`, memberId: member._id };
    }
    const memoryId = await ctx.db.insert("memories", { groupId: args.groupId, aboutMemberId: member._id, fact, createdAt: Date.now() });
    // The board is public by link: the feed says that a fact was noted, not what it is.
    await logActivity(ctx, args.groupId, "🧠", `Noted something about ${member.displayName}`, args.sourceMessageId);
    return { ok: true as const, message: `Noted for ${member.displayName}: ${fact}.`, memoryId, memberId: member._id };
  },
});

/** Links a local fact to its Supermemory document. */
export const setRemoteId = internalMutation({
  args: { memoryId: v.id("memories"), supermemoryId: v.string() },
  returns: v.null(),
  handler: async (ctx, { memoryId, supermemoryId }) => {
    // The member may have been forgotten in the meantime: then there is nothing to link.
    if (await ctx.db.get("memories", memoryId)) await ctx.db.patch("memories", memoryId, { supermemoryId });
    return null;
  },
});

/** recallFacts / wish warnings / gift ideas: who a name means and what is stored about them locally. */
export const factsFor = internalQuery({
  args: { groupId: v.id("groups"), speakerId: v.id("members"), aboutMember: v.string() },
  returns: v.union(
    v.object({ ok: v.literal(false), message: v.string() }),
    v.object({ ok: v.literal(true), memberId: v.id("members"), name: v.string(), facts: v.array(v.string()) }),
  ),
  handler: async (ctx, args) => {
    const who = await whoIs(ctx, args.groupId, args.speakerId, args.aboutMember);
    if (!who.ok) return who;
    const facts = await localFacts(ctx, args.groupId, who.member._id);
    return { ok: true as const, memberId: who.member._id, name: who.member.displayName, facts: facts.map((m) => m.fact) };
  },
});
