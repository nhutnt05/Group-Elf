// Secret Santa (docs/02 §3–4, docs/07 §3). The draw is code (lib/santa.ts,
// crypto RNG); the model only passes names and the budget text. Results are
// never posted in the group: each person DMs the line "santa" (inbound-first)
// and gets theirs privately, or opens their own /santa/<revealToken> page.
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, query, type QueryCtx } from "./_generated/server";
import { fail, groupMembers, inChat, logActivity, ok, toolResultValidator, toRefs } from "./activity";
import { randomToken } from "./lib/crypto";
import { resolveMember } from "./lib/members";
import { formatAmount, parseAmount } from "./lib/money";
import { santaDrawnNotice } from "./lib/notices";
import { cryptoRng, drawDerangement, SantaImpossible } from "./lib/santa";
import { enqueue } from "./outbox";

/** Fewer than 3 and everyone can work out who has whom. */
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 50;

/** The group's current (latest, not cancelled) round, if any. */
export async function activeRound(ctx: QueryCtx, groupId: Id<"groups">): Promise<Doc<"santaRounds"> | null> {
  const rounds = await ctx.db
    .query("santaRounds")
    .withIndex("by_group", (q) => q.eq("groupId", groupId))
    .order("desc")
    .take(5);
  return rounds.find((r) => r.status === "drawn") ?? null;
}

/** Agent tool startSecretSanta (docs/03 §1.3). */
export const createRound = internalMutation({
  args: {
    groupId: v.id("groups"),
    speakerId: v.id("members"),
    sourceMessageId: v.optional(v.id("messages")),
    budgetText: v.optional(v.string()),
    participants: v.optional(v.array(v.string())),
    exclude: v.optional(v.array(v.array(v.string()))),
    redraw: v.optional(v.boolean()),
  },
  returns: toolResultValidator,
  handler: async (ctx, args) => {
    const group = await ctx.db.get("groups", args.groupId);
    if (!group) return fail("Group not found.");

    let budgetMinor: number | undefined;
    if (args.budgetText?.trim()) {
      const parsed = parseAmount(args.budgetText, group.currency, group.minorDigits);
      if (parsed === null) return fail(`Couldn't read the budget "${args.budgetText}". Ask for it again.`);
      budgetMinor = parsed;
    }

    const existing = await activeRound(ctx, group._id);
    if (existing && !args.redraw) {
      return fail("A Secret Santa is already drawn in this group. Ask if they really want to redraw (everyone gets a new person).");
    }

    // Players: the names given, else everyone actually in the chat. Offline
    // people (grandma on the board) can't DM the line, so they can't play.
    const members = await groupMembers(ctx, group._id);
    const refs = toRefs(members);
    const resolve = (name: string): Id<"members"> | string => {
      const r = resolveMember(name, refs, args.speakerId);
      return r.kind === "found" ? (r.id as Id<"members">) : name;
    };
    let players: Id<"members">[];
    if (args.participants?.length) {
      const ids = args.participants.map(resolve);
      const unknown = ids.filter((x, i) => x === args.participants![i] && !members.some((m) => m._id === x));
      if (unknown.length) return fail(`I don't know who ${unknown.map((u) => `"${u}"`).join(", ")} is. Ask who they mean.`);
      players = [...new Set(ids as Id<"members">[])];
      const offline = members.filter((m) => players.includes(m._id) && !inChat(m));
      if (offline.length) {
        return fail(`${offline.map((m) => m.displayName).join(", ")} isn't in this chat, so they can't get their Secret Santa. Ask to leave them out.`);
      }
    } else {
      players = members.filter(inChat).map((m) => m._id);
    }
    if (players.length < MIN_PLAYERS) return fail(`Secret Santa needs at least ${MIN_PLAYERS} people in the chat.`);
    if (players.length > MAX_PLAYERS) return fail(`At most ${MAX_PLAYERS} people.`);

    const pairs: Array<[Id<"members">, Id<"members">]> = [];
    for (const pair of args.exclude ?? []) {
      if (pair.length !== 2) return fail("Exclusions are pairs of two names. Ask again.");
      const [a, b] = pair.map(resolve);
      const bad = [a, b].filter((x, i) => x === pair[i] && !members.some((m) => m._id === x));
      if (bad.length) return fail(`I don't know who ${bad.map((u) => `"${u}"`).join(", ")} is. Ask who they mean.`);
      pairs.push([a as Id<"members">, b as Id<"members">]);
    }

    let draw: Map<Id<"members">, Id<"members">>;
    try {
      draw = drawDerangement(players, pairs, cryptoRng);
    } catch (err) {
      if (err instanceof SantaImpossible) return fail("No draw works with those rules. Ask to drop an exclusion.");
      throw err;
    }

    if (existing) await ctx.db.patch("santaRounds", existing._id, { status: "cancelled" });
    const roundId = await ctx.db.insert("santaRounds", {
      groupId: group._id,
      status: "drawn",
      budgetMinor,
      participantIds: players,
      createdAt: Date.now(),
    });
    for (const [giverId, receiverId] of draw) {
      await ctx.db.insert("santaAssignments", { roundId, giverId, receiverId, revealToken: randomToken(24) });
    }

    const budget = budgetMinor !== undefined ? formatAmount(budgetMinor, group.currency, group.locale) : undefined;
    // The announcement is written by code, never the model, so it can't leak a pair.
    if (!group.paused) {
      await enqueue(ctx, {
        group,
        target: { kind: "space", spaceId: group.photonSpaceId },
        text: santaDrawnNotice(players.length, budget, group.locale),
        kind: "system",
        dedupeKey: `santa:${roundId}`,
      });
    }
    await logActivity(
      ctx,
      group._id,
      "🎅",
      `Secret Santa drawn for ${players.length} people${budget ? `, budget ${budget}` : ""}${existing ? " (redraw)" : ""}`,
      args.sourceMessageId,
    );
    return ok(`Drawn for ${players.length} people. The group was told to DM "santa". Don't add anything about who got whom.`);
  },
});

export type SantaReveal = { groupName: string; receiver: string; budget?: string; revealToken: string };

/**
 * Everything one person may see: for each of their groups with an active
 * round, who THEY give to. Used only by dm.ingest, keyed by their senderHash.
 */
export async function revealsForSender(ctx: QueryCtx, senderHash: string): Promise<SantaReveal[]> {
  const memberships = await ctx.db
    .query("members")
    .withIndex("by_sender", (q) => q.eq("senderHash", senderHash))
    .collect();
  const out: SantaReveal[] = [];
  for (const me of memberships) {
    const round = await activeRound(ctx, me.groupId);
    if (!round) continue;
    const mine = (
      await ctx.db
        .query("santaAssignments")
        .withIndex("by_round", (q) => q.eq("roundId", round._id))
        .collect()
    ).find((a) => a.giverId === me._id);
    if (!mine) continue;
    const group = await ctx.db.get("groups", me.groupId);
    const receiver = await ctx.db.get("members", mine.receiverId);
    if (!group || !receiver) continue;
    out.push({
      groupName: group.name,
      receiver: receiver.displayName,
      budget: round.budgetMinor !== undefined ? formatAmount(round.budgetMinor, group.currency, group.locale) : undefined,
      revealToken: mine.revealToken,
    });
  }
  return out;
}

/** Public reveal page: receiver's display name + budget + group name only. Wrong token or cancelled round → null. */
export const reveal = query({
  args: { revealToken: v.string() },
  returns: v.union(v.null(), v.object({ receiver: v.string(), budget: v.optional(v.string()), groupName: v.string() })),
  handler: async (ctx, { revealToken }) => {
    if (revealToken.length < 16 || revealToken.length > 100) return null;
    const a = await ctx.db
      .query("santaAssignments")
      .withIndex("by_token", (q) => q.eq("revealToken", revealToken))
      .first();
    if (!a) return null;
    const round = await ctx.db.get("santaRounds", a.roundId);
    if (!round || round.status !== "drawn") return null;
    const group = await ctx.db.get("groups", round.groupId);
    const receiver = await ctx.db.get("members", a.receiverId);
    if (!group || !receiver) return null;
    return {
      receiver: receiver.displayName,
      budget: round.budgetMinor !== undefined ? formatAmount(round.budgetMinor, group.currency, group.locale) : undefined,
      groupName: group.name,
    };
  },
});
