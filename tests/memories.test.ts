// rememberFact / recallFacts, database side (docs/03 §5). Supermemory itself is
// a Node adapter (convex/adapters/supermemory.ts) and is not called here.
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { senderHash } from "../convex/lib/crypto";
import { modules } from "./test.setup";

const SECRET = "test-sender-hash-secret";
const newT = () => convexTest(schema, modules);
type T = ReturnType<typeof newT>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-22T05:00:00Z"));
  vi.stubEnv("SENDER_HASH_SECRET", SECRET);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

let seq = 0;
async function family(t: T) {
  for (const phone of ["+15550000001", "+15550000002"]) {
    await t.mutation(internal.messages.ingest, {
      photonSpaceId: "chat-guid-family",
      photonMessageId: `m${++seq}`,
      senderHash: await senderHash(SECRET, phone),
      kind: "text",
      text: "hi",
      urls: [],
    });
  }
  return await t.run(async (ctx) => {
    const group = (await ctx.db.query("groups").first())!;
    const [linh, mom] = await ctx.db.query("members").collect();
    await ctx.db.patch("members", linh._id, { displayName: "Linh", aliases: [] });
    await ctx.db.patch("members", mom._id, { displayName: "Mom", aliases: ["mẹ"] });
    return { groupId: group._id, linh: linh._id, mom: mom._id };
  });
}

describe("memories.remember", () => {
  test("stores the fact for the member an alias names, once; the feed doesn't show it", async () => {
    const t = newT();
    const f = await family(t);
    const first = await t.mutation(internal.memories.remember, { groupId: f.groupId, speakerId: f.linh, aboutMember: "mẹ", fact: " allergic to wool " });
    expect(first).toMatchObject({ ok: true, memberId: f.mom, message: "Noted for Mom: allergic to wool." });
    const again = await t.mutation(internal.memories.remember, { groupId: f.groupId, speakerId: f.linh, aboutMember: "Mom", fact: "Allergic to wool" });
    expect(again).toMatchObject({ ok: true, message: "Already noted for Mom." });
    expect(again).not.toHaveProperty("memoryId");
    const rows = await t.run(async (ctx) => await ctx.db.query("memories").collect());
    expect(rows.map((r) => [r.aboutMemberId, r.fact])).toEqual([[f.mom, "allergic to wool"]]);
    const feed = await t.run(async (ctx) => await ctx.db.query("activity").collect());
    expect(feed.map((a) => a.text)).toContain("Noted something about Mom");
    expect(feed.some((a) => a.text.includes("wool"))).toBe(false);
  });

  test('"me" is the speaker; unknown names and empty facts ask back', async () => {
    const t = newT();
    const f = await family(t);
    expect(await t.mutation(internal.memories.remember, { groupId: f.groupId, speakerId: f.linh, aboutMember: "me", fact: "wears size M" })).toMatchObject({ ok: true, memberId: f.linh });
    expect(await t.mutation(internal.memories.remember, { groupId: f.groupId, speakerId: f.linh, aboutMember: "Uncle Bob", fact: "likes golf" })).toMatchObject({ ok: false });
    expect(await t.mutation(internal.memories.remember, { groupId: f.groupId, speakerId: f.linh, aboutMember: "Mom", fact: "  " })).toMatchObject({ ok: false });
  });

  test("setRemoteId links the Supermemory document; a forgotten fact is skipped", async () => {
    const t = newT();
    const f = await family(t);
    const r = await t.mutation(internal.memories.remember, { groupId: f.groupId, speakerId: f.linh, aboutMember: "Mom", fact: "loves jazz" });
    if (!r.ok || !r.memoryId) throw new Error("not saved");
    await t.mutation(internal.memories.setRemoteId, { memoryId: r.memoryId, supermemoryId: "doc_1" });
    expect((await t.run(async (ctx) => await ctx.db.get("memories", r.memoryId)))?.supermemoryId).toBe("doc_1");
    await t.run(async (ctx) => await ctx.db.delete("memories", r.memoryId));
    await t.mutation(internal.memories.setRemoteId, { memoryId: r.memoryId, supermemoryId: "doc_2" });
  });
});

describe("memories.factsFor", () => {
  test("newest first, by name or alias", async () => {
    const t = newT();
    const f = await family(t);
    await t.mutation(internal.memories.remember, { groupId: f.groupId, speakerId: f.linh, aboutMember: "Mom", fact: "allergic to wool" });
    vi.advanceTimersByTime(1000);
    await t.mutation(internal.memories.remember, { groupId: f.groupId, speakerId: f.linh, aboutMember: "Mom", fact: "wears size M" });
    expect(await t.query(internal.memories.factsFor, { groupId: f.groupId, speakerId: f.linh, aboutMember: "mẹ" })).toEqual({
      ok: true,
      memberId: f.mom,
      name: "Mom",
      facts: ["wears size M", "allergic to wool"],
    });
    expect(await t.query(internal.memories.factsFor, { groupId: f.groupId, speakerId: f.linh, aboutMember: "Grandpa" })).toMatchObject({ ok: false });
  });
});

describe("forget me (docs/02 §4.1) and Supermemory", () => {
  test("deletes local facts and schedules the Supermemory namespace delete", async () => {
    const t = newT();
    const f = await family(t);
    await t.mutation(internal.memories.remember, { groupId: f.groupId, speakerId: f.linh, aboutMember: "Mom", fact: "allergic to wool" });
    expect(await t.mutation(internal.members.forget, { memberId: f.mom })).toBe(true);
    expect(await t.run(async (ctx) => await ctx.db.query("memories").collect())).toEqual([]);
    const jobs = await t.run(async (ctx) => await ctx.db.system.query("_scheduled_functions").collect());
    const forget = jobs.filter((j) => j.name.includes("supermemory"));
    expect(forget).toHaveLength(1);
    expect(forget[0].name).toBe("adapters/supermemory:forgetFacts");
    expect(forget[0].args[0]).toEqual({ groupId: f.groupId, memberId: f.mom });
  });
});
