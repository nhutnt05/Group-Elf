// Shared expenses (docs/03 §1.3 addExpense, getBalances, undoLastExpense).
// Amounts are parsed and formatted here, never by the model.
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { fail, groupMembers, inChat, logActivity, ok, toolResultValidator, toRefs } from "./activity";
import { resolveMember } from "./lib/members";
import { formatAmount, parseAmount } from "./lib/money";
import { computeBalances, settleUp } from "./lib/settle";

const toolArgs = { groupId: v.id("groups"), speakerId: v.id("members"), sourceMessageId: v.optional(v.id("messages")) };

export const add = internalMutation({
  args: {
    ...toolArgs,
    amountText: v.string(),
    description: v.string(),
    paidBy: v.optional(v.string()),
    splitAmong: v.optional(v.array(v.string())),
  },
  returns: toolResultValidator,
  handler: async (ctx, args) => {
    const group = await ctx.db.get("groups", args.groupId);
    if (!group) return fail("Group not found.");
    const amountMinor = parseAmount(args.amountText, group.currency, group.minorDigits);
    if (amountMinor === null) return fail(`Couldn't read the amount "${args.amountText}" in ${group.currency}. Ask how much.`);

    const members = await groupMembers(ctx, group._id);
    const refs = toRefs(members);
    const byId = new Map(members.map((m) => [m._id as string, m]));

    let payer = args.speakerId;
    if (args.paidBy?.trim()) {
      const r = resolveMember(args.paidBy, refs, args.speakerId);
      if (r.kind !== "found") return fail(`I don't know who "${args.paidBy}" is. Ask who paid.`);
      payer = r.id as Id<"members">;
    }

    const among: Id<"members">[] = [];
    for (const name of args.splitAmong ?? []) {
      const r = resolveMember(name, refs, args.speakerId);
      if (r.kind !== "found") return fail(`I don't know who "${name}" is. Ask who shares it.`);
      if (!among.includes(r.id as Id<"members">)) among.push(r.id as Id<"members">);
    }
    // Empty = everyone in the chat at creation time, resolved and stored (docs/02 §1).
    const splitAmong = among.length > 0 ? among : members.filter(inChat).map((m) => m._id);
    if (splitAmong.length === 0) return fail("Nobody to split with yet.");

    const description = args.description.trim().slice(0, 120) || "expense";
    await ctx.db.insert("expenses", {
      groupId: group._id,
      paidByMemberId: payer,
      amountMinor,
      description,
      splitAmong,
      sourceMessageId: args.sourceMessageId,
      deleted: false,
      createdAt: Date.now(),
    });
    const amount = formatAmount(amountMinor, group.currency, group.locale);
    const payerName = byId.get(payer)?.displayName ?? "Someone";
    await logActivity(ctx, group._id, "💸", `${payerName} paid ${amount} for ${description}`, args.sourceMessageId);
    // Say exactly who shares it, so the reply never doubts a correct split
    // ("the group has 5 members…" when one of them isn't in the chat).
    const sharers = splitAmong.map((id) => byId.get(id)?.displayName ?? "someone").join(", ");
    const who = among.length > 0 ? sharers : `everyone in the chat: ${sharers}`;
    const offline = among.length > 0 ? [] : members.filter((m) => !m.isBot && m.senderHash.startsWith("offline:")).map((m) => m.displayName);
    const note = offline.length
      ? ` ${offline.join(", ")} ${offline.length > 1 ? "are" : "is"} on the board but not in the chat, so not included. That's correct, don't ask about it.`
      : "";
    return ok(`Saved: ${payerName} paid ${amount} for ${description}, split ${splitAmong.length} ways (${who}).${note}`);
  },
});

export const undoLast = internalMutation({
  args: toolArgs,
  returns: toolResultValidator,
  handler: async (ctx, args) => {
    const group = await ctx.db.get("groups", args.groupId);
    if (!group) return fail("Group not found.");
    const recent = await ctx.db
      .query("expenses")
      .withIndex("by_group", (q) => q.eq("groupId", group._id))
      .order("desc")
      .take(50);
    const last = recent.find((e) => !e.deleted && e.paidByMemberId === args.speakerId);
    if (!last) return fail("You have no expense to undo.");
    await ctx.db.patch("expenses", last._id, { deleted: true });
    const amount = formatAmount(last.amountMinor, group.currency, group.locale);
    await logActivity(ctx, group._id, "↩️", `Removed expense: ${amount} for ${last.description}`);
    return ok(`Removed: ${amount} for ${last.description}.`);
  },
});

/** Settle-up for a group, formatted by code. Shared by the agent tool and the board. */
export async function settlement(ctx: QueryCtx, group: Doc<"groups">) {
  const expenses = await ctx.db
    .query("expenses")
    .withIndex("by_group", (q) => q.eq("groupId", group._id))
    .collect();
  const members = await groupMembers(ctx, group._id);
  const ids = new Set<string>(members.map((m) => m._id));
  // Members who left the board (not in `members` any more) still count if they appear in expenses.
  for (const e of expenses) {
    ids.add(e.paidByMemberId);
    for (const id of e.splitAmong) ids.add(id);
  }
  const balances = computeBalances(
    expenses.map((e) => ({ paidByMemberId: e.paidByMemberId as string, amountMinor: e.amountMinor, splitAmong: e.splitAmong as string[], deleted: e.deleted })),
    [...ids],
  );
  const names = new Map<string, string>();
  for (const id of ids) names.set(id, (await ctx.db.get("members", id as Id<"members">))?.displayName ?? "Former member");
  const transfers = settleUp(balances).map((t) => ({
    from: names.get(t.from)!,
    to: names.get(t.to)!,
    amountMinor: t.amountMinor,
    amount: formatAmount(t.amountMinor, group.currency, group.locale),
  }));
  return { balances, names, transfers, count: expenses.filter((e) => !e.deleted).length };
}

export const balancesForAgent = internalQuery({
  args: { groupId: v.id("groups") },
  returns: toolResultValidator,
  handler: async (ctx, { groupId }) => {
    const group = await ctx.db.get("groups", groupId);
    if (!group) return fail("Group not found.");
    const { transfers, count } = await settlement(ctx, group);
    if (count === 0) return ok("No expenses yet.");
    if (transfers.length === 0) return ok("Everyone is even.");
    return ok(transfers.map((t) => `${t.from} → ${t.to}: ${t.amount}`).join("; "));
  },
});
