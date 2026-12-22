// P4.2 — Secret Santa: draw, privacy of the announcement, inbound-first DM reveal.
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { senderHash } from "../convex/lib/crypto";
import { isSantaRequest } from "../convex/lib/text";
import schema from "../convex/schema";
import { modules } from "./test.setup";

const SECRET = "test-sender-hash-secret";
const SPACE = "chat-guid-family";
const PHONES = ["+84900000001", "+84900000002", "+84900000003", "+84900000004"];
const NAMES = ["Linh", "Minh", "Mom", "Dad"];
const newT = () => convexTest(schema, modules);
type T = ReturnType<typeof newT>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-19T05:00:00Z"));
  vi.stubEnv("SENDER_HASH_SECRET", SECRET);
  vi.stubEnv("PUBLIC_APP_URL", "https://groupelf.test");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

let seq = 0;
async function family(t: T) {
  for (const p of PHONES) {
    await t.mutation(internal.messages.ingest, {
      photonSpaceId: SPACE, photonMessageId: `s${++seq}`, senderHash: await senderHash(SECRET, p), kind: "text", text: "hi", urls: [],
    });
  }
  return await t.run(async (ctx) => {
    const group = (await ctx.db.query("groups").first())!;
    const members = await ctx.db.query("members").collect();
    for (const [i, m] of members.entries()) await ctx.db.patch("members", m._id, { displayName: NAMES[i] });
    return { groupId: group._id, ids: members.map((m) => m._id) };
  });
}

const draw = (t: T, f: { groupId: Id<"groups">; ids: Id<"members">[] }, extra: Record<string, unknown> = {}) =>
  t.mutation(internal.santa.createRound, { groupId: f.groupId, speakerId: f.ids[0], ...extra });

async function dmSanta(t: T, phone: string, text = "santa") {
  await t.mutation(internal.dm.ingest, {
    photonMessageId: `d${++seq}`, senderHash: await senderHash(SECRET, phone), sealedSpace: `sealed-${phone.slice(-2)}`, text,
  });
  return await t.run(async (ctx) => (await ctx.db.query("outbox").order("desc").first())!);
}

describe("santa.createRound", () => {
  test("everyone in the chat draws someone else; tokens are unique; the group hears no names", async () => {
    const t = newT();
    const f = await family(t);
    const res = await draw(t, f, { budgetText: "$50" });
    expect(res.ok).toBe(true);

    const { round, pairs } = await t.run(async (ctx) => {
      const round = (await ctx.db.query("santaRounds").first())!;
      const pairs = await ctx.db.query("santaAssignments").collect();
      return { round, pairs };
    });
    expect(round).toMatchObject({ status: "drawn", budgetMinor: 5_000 });
    expect(round.participantIds).toHaveLength(4);
    expect(pairs).toHaveLength(4);
    expect(pairs.every((p) => p.giverId !== p.receiverId)).toBe(true);
    expect(new Set(pairs.map((p) => p.receiverId)).size).toBe(4);
    expect(new Set(pairs.map((p) => p.revealToken)).size).toBe(4);
    expect(pairs.every((p) => p.revealToken.length >= 30)).toBe(true);

    const announce = await t.run(async (ctx) =>
      (await ctx.db.query("outbox").collect()).find((o) => o.dedupeKey.startsWith("santa:"))!,
    );
    expect(announce).toMatchObject({ kind: "system", target: { kind: "space", spaceId: SPACE } });
    expect(announce.text).toContain("santa");
    expect(announce.text).toContain("4");
    for (const name of NAMES) expect(announce.text).not.toContain(name);
    const feed = await t.run(async (ctx) => await ctx.db.query("activity").collect());
    const line = feed.find((a) => a.icon === "🎅")!;
    for (const name of NAMES) expect(line.text).not.toContain(name);
    expect(res.message).not.toMatch(/Linh|Minh|Mom|Dad/);
  });

  test("exclusions are respected (couples never draw each other)", async () => {
    const t = newT();
    const f = await family(t);
    for (let i = 0; i < 15; i++) {
      await draw(t, f, { exclude: [["Mom", "Dad"]], redraw: i > 0 });
    }
    const pairs = await t.run(async (ctx) => {
      const rounds = await ctx.db.query("santaRounds").collect();
      const live = rounds.filter((r) => r.status === "drawn");
      expect(live).toHaveLength(1);
      return await ctx.db.query("santaAssignments").collect();
    });
    const [, , mom, dad] = f.ids;
    expect(pairs.some((p) => (p.giverId === mom && p.receiverId === dad) || (p.giverId === dad && p.receiverId === mom))).toBe(false);
  });

  test("a second draw needs an explicit redraw, which cancels the first", async () => {
    const t = newT();
    const f = await family(t);
    await draw(t, f);
    const again = await draw(t, f);
    expect(again.ok).toBe(false);
    expect(again.message).toContain("redraw");
    expect((await draw(t, f, { redraw: true })).ok).toBe(true);
    const statuses = await t.run(async (ctx) => (await ctx.db.query("santaRounds").collect()).map((r) => r.status));
    expect(statuses.sort()).toEqual(["cancelled", "drawn"]);
  });

  test("refuses: fewer than 3, unknown names, offline people, unreadable budget, impossible rules", async () => {
    const t = newT();
    const f = await family(t);
    expect((await draw(t, f, { participants: ["Linh", "Minh"] })).message).toContain("at least 3");
    expect((await draw(t, f, { participants: ["Linh", "Minh", "Santa Claus"] })).message).toContain("Santa Claus");
    expect((await draw(t, f, { budgetText: "lots" })).ok).toBe(false);
    expect((await draw(t, f, { participants: ["Linh", "Minh", "Mom"], exclude: [["Linh", "Minh"], ["Minh", "Mom"]] })).message).toContain(
      "No draw works",
    );
    expect((await draw(t, f, { exclude: [["Linh"]] })).ok).toBe(false);

    await t.run(async (ctx) =>
      await ctx.db.insert("members", { groupId: f.groupId, senderHash: "offline:x", displayName: "Grandma", aliases: [], isBot: false, joinedAt: 0 }),
    );
    expect((await draw(t, f, { participants: ["Linh", "Minh", "Grandma"] })).message).toContain("isn't in this chat");
    // Default players = people in the chat; grandma (offline) is left out.
    expect((await draw(t, f)).ok).toBe(true);
    const round = await t.run(async (ctx) => (await ctx.db.query("santaRounds").first())!);
    expect(round.participantIds).toHaveLength(4);
  });

  test("a paused group gets no announcement", async () => {
    const t = newT();
    const f = await family(t);
    await t.run(async (ctx) => await ctx.db.patch("groups", f.groupId, { paused: true }));
    expect((await draw(t, f)).ok).toBe(true);
    const outbox = await t.run(async (ctx) => await ctx.db.query("outbox").collect());
    expect(outbox.some((o) => o.dedupeKey.startsWith("santa:"))).toBe(false);
  });
});

describe("DM “santa” (inbound-first reveal)", () => {
  test("each phone gets only its own receiver, privately, with its reveal link", async () => {
    const t = newT();
    const f = await family(t);
    await draw(t, f, { budgetText: "$50" });
    const pairs = await t.run(async (ctx) => await ctx.db.query("santaAssignments").collect());

    for (const [i, phone] of PHONES.entries()) {
      const msg = await dmSanta(t, phone);
      const mine = pairs.find((p) => p.giverId === f.ids[i])!;
      const receiver = NAMES[f.ids.indexOf(mine.receiverId)];
      expect(msg.kind).toBe("reply");
      expect(msg.target.kind).toBe("dm");
      expect(msg.text).toContain(`Secret Santa for ${receiver}`);
      expect(msg.text).toContain(`https://groupelf.test/santa/${mine.revealToken}`);
      // No other pair leaks into this DM.
      for (const other of pairs.filter((p) => p !== mine)) expect(msg.text).not.toContain(other.revealToken);
      const reveal = await t.query(api.santa.reveal, { revealToken: mine.revealToken });
      expect(reveal?.receiver).toBe(receiver);
    }
  });

  test("no round yet, or a stranger → a plain 'no Secret Santa' answer", async () => {
    const t = newT();
    await family(t);
    expect((await dmSanta(t, PHONES[0])).text).toContain("No Secret Santa");
    expect((await dmSanta(t, "+84999999999", "@elf santa")).text).toContain("No Secret Santa");
  });

  test("a cancelled round's links stop working", async () => {
    const t = newT();
    const f = await family(t);
    await draw(t, f);
    const old = await t.run(async (ctx) => (await ctx.db.query("santaAssignments").first())!.revealToken);
    await draw(t, f, { redraw: true });
    expect(await t.query(api.santa.reveal, { revealToken: old })).toBeNull();
  });
});

test("isSantaRequest", () => {
  for (const s of ["santa", "Santa!", "secret santa", "@elf santa", "elf secret santa 🎅", "ông già noel"]) expect(isSantaRequest(s)).toBe(true);
  for (const s of ["santa is coming", "who is my santa?", "hi", ""]) expect(isSantaRequest(s)).toBe(false);
});
