// Family pilot counts (docs/pilot.md). Numbers only: no names, ids, phone
// numbers, sender hashes or message text ever leave this query.
// Run with scripts/pilot-stats.ts (`npx convex run pilot:stats …`).
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalQuery } from "./_generated/server";
import { inChat } from "./activity";

/** Upper bound per table: a family pilot is far below it; `truncated` says if it was hit. */
export const PILOT_MAX_ROWS = 5000;

const counter = () => ({}) as Record<string, number>;
const bump = (c: Record<string, number>, k: string) => (c[k] = (c[k] ?? 0) + 1);

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export const stats = internalQuery({
  args: { shareToken: v.string(), since: v.optional(v.number()) },
  returns: v.union(v.null(), v.any()),
  handler: async (ctx, { shareToken, since = 0 }) => {
    const group = await ctx.db
      .query("groups")
      .withIndex("by_share", (q) => q.eq("shareToken", shareToken))
      .unique();
    if (!group) return null;
    const gid = group._id;
    const after = <T extends { createdAt: number }>(rows: T[]) => rows.filter((r) => r.createdAt >= since);
    let truncated = false;
    const take = async <T,>(p: Promise<T[]>) => {
      const rows = await p;
      if (rows.length >= PILOT_MAX_ROWS) truncated = true;
      return rows;
    };

    const members = await take(ctx.db.query("members").withIndex("by_group", (q) => q.eq("groupId", gid)).take(PILOT_MAX_ROWS));
    const messages = await take(
      ctx.db
        .query("messages")
        .withIndex("by_group_time", (q) => q.eq("groupId", gid).gte("createdAt", since))
        .take(PILOT_MAX_ROWS),
    );

    // Messages and what the agent did with them.
    const byKind = counter();
    const byStatus = counter();
    const tools = counter();
    const toolFailures = counter();
    const latencies: number[] = [];
    const voiceLatencies: number[] = [];
    let runs = 0;
    let modelErrors = 0;
    let voiceTranscribed = 0;
    let voiceFailed = 0;
    for (const m of messages) {
      bump(byKind, m.kind);
      bump(byStatus, m.status);
      if (m.kind === "audio" && m.transcript) voiceTranscribed++;
      const run: Doc<"agentRuns"> | null = await ctx.db
        .query("agentRuns")
        .withIndex("by_message", (q) => q.eq("messageId", m._id))
        .first();
      if (!run) continue;
      runs++;
      if (run.error) {
        if (run.model === "assemblyai") voiceFailed++;
        else modelErrors++;
      } else {
        (m.kind === "audio" ? voiceLatencies : latencies).push(run.latencyMs);
      }
      for (const call of run.toolCalls) {
        bump(tools, call.name);
        if (!call.ok) bump(toolFailures, call.name);
      }
    }

    const items = after(await take(ctx.db.query("wishlistItems").withIndex("by_group", (q) => q.eq("groupId", gid)).take(PILOT_MAX_ROWS)));
    const itemStatus = counter();
    for (const i of items) bump(itemStatus, i.status);
    let watches = 0;
    for (const i of items) if (i.url) watches++;

    const expenses = after(await take(ctx.db.query("expenses").withIndex("by_group", (q) => q.eq("groupId", gid)).take(PILOT_MAX_ROWS)));
    const events = (await take(ctx.db.query("events").withIndex("by_group_time", (q) => q.eq("groupId", gid)).take(PILOT_MAX_ROWS))).filter(
      (e) => e.createdAt >= since,
    );
    const santa = after(await take(ctx.db.query("santaRounds").withIndex("by_group", (q) => q.eq("groupId", gid)).take(PILOT_MAX_ROWS)));
    const ideas = await take(
      ctx.db
        .query("giftIdeas")
        .withIndex("by_group", (q) => q.eq("groupId", gid).gte("createdAt", since))
        .take(PILOT_MAX_ROWS),
    );
    const wrapped = await take(
      ctx.db
        .query("wrappedCards")
        .withIndex("by_group", (q) => q.eq("groupId", gid).gte("createdAt", since))
        .take(PILOT_MAX_ROWS),
    );
    const facts = after(await take(ctx.db.query("memories").withIndex("by_group_member", (q) => q.eq("groupId", gid)).take(PILOT_MAX_ROWS)));

    return {
      since: since || null,
      truncated,
      people: {
        inChat: members.filter(inChat).length,
        onBoardOnly: members.filter((m) => m.senderHash.startsWith("offline:")).length,
        forgotten: members.filter((m) => m.senderHash.startsWith("forgotten:")).length,
      },
      messages: { total: messages.length, byKind, byStatus },
      agent: {
        runs,
        modelErrors,
        medianReplyMs: median(latencies),
        tools,
        toolFailures,
      },
      voiceNotes: { received: byKind.audio ?? 0, transcribed: voiceTranscribed, failed: voiceFailed, medianReplyMs: median(voiceLatencies) },
      wishlist: { added: items.length, byStatus: itemStatus, withLink: watches },
      expenses: { added: expenses.filter((e) => !e.deleted).length, undone: expenses.filter((e) => e.deleted).length },
      settleUps: tools.getBalances ?? 0,
      events: events.length,
      secretSanta: { rounds: santa.filter((r) => r.status === "drawn").length },
      giftIdeaLists: ideas.length,
      wrappedCards: wrapped.length,
      factsNoted: facts.length,
      paused: group.paused,
    };
  },
});
