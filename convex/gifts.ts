// Gift ideas, database side (docs/03 §1.3 suggestGifts). The search and the
// scraping run in agent/process.ts (Node); prices come only from scraped pages.
import { v } from "convex/values";
import { fail, groupMembers, logActivity, ok, toRefs, toolResultValidator } from "./activity";
import { internalMutation, internalQuery } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { avoidTerms, IDEAS_TTL_MS, ideasText, likeTerms } from "./lib/gifts";
import { resolveMember } from "./lib/members";
import { parseAmount } from "./lib/money";
import { enqueue } from "./outbox";

const ideaValidator = v.object({
  title: v.string(),
  url: v.string(),
  priceMinor: v.number(),
  imageUrl: v.optional(v.string()),
  source: v.union(v.literal("firecrawl"), v.literal("anchor")),
});

/**
 * Who the ideas are for, the budget in minor units (lib/money), and what we
 * know about them from the local `memories` table. agent/process.ts adds
 * what Supermemory recalls (docs/03 §5) and recomputes avoid/likes.
 */
export const context = internalQuery({
  args: { groupId: v.id("groups"), speakerId: v.id("members"), forMember: v.string(), budgetText: v.optional(v.string()) },
  returns: v.union(
    v.object({ ok: v.literal(false), message: v.string() }),
    v.object({
      ok: v.literal(true),
      forMemberId: v.id("members"),
      forName: v.string(),
      budgetMinor: v.optional(v.number()),
      currency: v.string(),
      minorDigits: v.number(),
      locale: v.union(v.literal("en"), v.literal("vi")),
      facts: v.array(v.string()),
      avoid: v.array(v.string()),
      likes: v.array(v.string()),
    }),
  ),
  handler: async (ctx, args) => {
    const group = await ctx.db.get("groups", args.groupId);
    if (!group) return { ok: false as const, message: "Group not found." };
    if (!args.forMember.trim()) return { ok: false as const, message: "Who are the ideas for? Ask." };
    const members = await groupMembers(ctx, group._id);
    const found = resolveMember(args.forMember, toRefs(members), args.speakerId);
    if (found.kind !== "found") {
      return { ok: false as const, message: `I don't know who "${args.forMember}" is in this group. Ask who the gift is for.` };
    }
    const member = members.find((m) => m._id === found.id)!;
    let budgetMinor: number | undefined;
    if (args.budgetText?.trim()) {
      const parsed = parseAmount(args.budgetText, group.currency, group.minorDigits);
      if (parsed === null) return { ok: false as const, message: `Couldn't read the budget "${args.budgetText}". Ask for it again.` };
      budgetMinor = parsed;
    }
    const memories = await ctx.db
      .query("memories")
      .withIndex("by_group_member", (q) => q.eq("groupId", group._id).eq("aboutMemberId", member._id))
      .take(50);
    const facts = memories.map((m) => m.fact);
    return {
      ok: true as const,
      forMemberId: member._id,
      forName: member.displayName,
      budgetMinor,
      currency: group.currency,
      minorDigits: group.minorDigits,
      locale: group.locale,
      facts,
      avoid: avoidTerms(facts),
      likes: likeTerms(facts),
    };
  },
});

/** Stores the ideas and sends the list (written by code, prices formatted by code). */
export const save = internalMutation({
  args: {
    groupId: v.id("groups"),
    forMemberId: v.id("members"),
    budgetMinor: v.optional(v.number()),
    ideas: v.array(ideaValidator),
    sourceMessageId: v.optional(v.id("messages")),
  },
  returns: toolResultValidator,
  handler: async (ctx, args) => {
    const group = await ctx.db.get("groups", args.groupId);
    const member = await ctx.db.get("members", args.forMemberId);
    if (!group || !member) return fail("Group not found.");
    const id = await ctx.db.insert("giftIdeas", { ...args, createdAt: Date.now() });
    if (!group.paused) {
      await enqueue(ctx, {
        group,
        target: { kind: "space", spaceId: group.photonSpaceId },
        text: ideasText({ forName: member.displayName, ideas: args.ideas, currency: group.currency, locale: group.locale, budgetMinor: args.budgetMinor }),
        kind: "reply",
        dedupeKey: `gifts:${args.sourceMessageId ?? id}`,
      });
    }
    await logActivity(ctx, group._id, "💡", `${args.ideas.length} gift ideas found for ${member.displayName}`, args.sourceMessageId);
    return ok(`Sent ${args.ideas.length} ideas to the chat. Don't repeat them or their prices.`);
  },
});

/** Idea number `n` (1-based) of the group's latest list, if it is less than a day old. */
export const pick = internalQuery({
  args: { groupId: v.id("groups"), n: v.number(), now: v.number() },
  returns: v.union(
    v.object({ ok: v.literal(false), message: v.string() }),
    v.object({ ok: v.literal(true), forName: v.string(), idea: ideaValidator }),
  ),
  handler: async (ctx, { groupId, n, now }) => {
    const latest = await ctx.db
      .query("giftIdeas")
      .withIndex("by_group", (q) => q.eq("groupId", groupId))
      .order("desc")
      .first();
    if (!latest || now - latest.createdAt > IDEAS_TTL_MS) {
      return { ok: false as const, message: "There is no recent list of gift ideas. Offer to look for some." };
    }
    if (!Number.isInteger(n) || n < 1 || n > latest.ideas.length) {
      return { ok: false as const, message: `The last list has ${latest.ideas.length} ideas. Ask which number.` };
    }
    const member = await ctx.db.get("members", latest.forMemberId as Id<"members">);
    if (!member) return { ok: false as const, message: "That person is no longer in the group." };
    return { ok: true as const, forName: member.displayName, idea: latest.ideas[n - 1] };
  },
});
