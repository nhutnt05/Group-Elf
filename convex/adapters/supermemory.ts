"use node";
// Supermemory (docs/03 §5): long-term facts about family members (sizes,
// allergies, likes) for wish warnings and gift ideas. SDK v5, read 2026-12-22:
// https://supermemory.ai/docs/integrations/supermemory-sdk.md — namespace-first:
//   new Supermemory({ apiKey }) · add(namespace, { content, id, metadata, dreaming })
//   search(namespace, { query, limit }) → results[].memory | chunk
//   namespaces.delete(namespace) → deletes everything stored in it.
// One namespace per member of a group (lib/facts memberNamespace): "forget me"
// deletes that member's namespace. Off (no-ops) until SUPERMEMORY_API_KEY is set.
import { v } from "convex/values";
import { NotFoundError, Supermemory } from "supermemory";
import { internal } from "../_generated/api";
import { env, internalAction } from "../_generated/server";
import { memberNamespace, NAMESPACE_RE } from "../lib/facts";
import { captureError } from "./sentry";

/** The agent waits for recall: keep it short, never retry inside a reply. */
const RECALL_TIMEOUT_S = 6;
const WRITE_TIMEOUT_S = 15;
export const RECALL_LIMIT = 5;
export const FORGET_ATTEMPTS = 3;
const FORGET_RETRY_MS = 5 * 60 * 1000;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 300);

function client(): Supermemory | null {
  const apiKey = env.SUPERMEMORY_API_KEY;
  return apiKey ? new Supermemory({ apiKey, maxRetries: 1 }) : null;
}

function namespace(groupId: string, memberId: string): string {
  const ns = memberNamespace(groupId, memberId);
  if (!NAMESPACE_RE.test(ns)) throw new Error("invalid Supermemory namespace");
  return ns;
}

export type RememberResult = { ok: true; id: string } | { ok: false; configured: boolean; reason: string };

/**
 * Mirrors one fact into the member's namespace. `dreaming: "instant"` makes it
 * searchable within about a minute (the default batches extraction).
 * The local memory id is the document id, so a retry never duplicates it.
 */
export async function rememberRemote(groupId: string, memberId: string, memoryId: string, fact: string): Promise<RememberResult> {
  const sm = client();
  if (!sm) return { ok: false, configured: false, reason: "SUPERMEMORY_API_KEY is not set" };
  try {
    const res = await sm.add(
      namespace(groupId, memberId),
      { content: fact, id: memoryId, metadata: { source: "groupelf", kind: "member-fact" }, dreaming: "instant" },
      { timeoutInSeconds: WRITE_TIMEOUT_S },
    );
    return { ok: true, id: res.id };
  } catch (err) {
    console.warn(`[supermemory] add failed: ${message(err)}`);
    await captureError(err, { where: "supermemory.add", memoryId });
    return { ok: false, configured: true, reason: message(err) };
  }
}

/**
 * Facts about one member that match `query`, best first. Never throws: when
 * Supermemory is off, slow or empty the agent goes on with local facts only.
 */
export async function recallRemote(groupId: string, memberId: string, query: string): Promise<string[]> {
  const sm = client();
  if (!sm || !query.trim()) return [];
  try {
    const res = await sm.search(namespace(groupId, memberId), { query: query.slice(0, 300), limit: RECALL_LIMIT }, { timeoutInSeconds: RECALL_TIMEOUT_S, maxRetries: 0 });
    return res.results.map((r) => (r.memory ?? r.chunk ?? "").trim()).filter((x) => x.length > 0);
  } catch (err) {
    if (err instanceof NotFoundError) return []; // nothing stored for this member yet
    console.warn(`[supermemory] search failed: ${message(err)}`);
    return [];
  }
}

/**
 * "@elf forget me" (members.forgetMember schedules this): deletes the
 * member's whole namespace. Retried a few times; a namespace that never
 * existed counts as done.
 */
export const forgetFacts = internalAction({
  args: { groupId: v.id("groups"), memberId: v.id("members"), attempt: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, { groupId, memberId, attempt = 1 }) => {
    const sm = client();
    if (!sm) return null;
    try {
      await sm.namespaces.delete(namespace(groupId, memberId), undefined, { timeoutInSeconds: WRITE_TIMEOUT_S });
    } catch (err) {
      if (err instanceof NotFoundError) return null;
      console.warn(`[supermemory] forget failed (attempt ${attempt}): ${message(err)}`);
      await captureError(err, { where: "supermemory.forget", memberId, attempt });
      if (attempt < FORGET_ATTEMPTS) {
        await ctx.scheduler.runAfter(FORGET_RETRY_MS, internal.adapters.supermemory.forgetFacts, { groupId, memberId, attempt: attempt + 1 });
      }
    }
    return null;
  },
});
