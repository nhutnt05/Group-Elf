// Family pilot counts (docs/pilot.md): numbers only, nothing that identifies anyone.
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { senderHash } from "../convex/lib/crypto";
import { modules } from "./test.setup";

const SECRET = "test-sender-hash-secret";
const PHONE = "+15557654321";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-24T05:00:00Z"));
  vi.stubEnv("SENDER_HASH_SECRET", SECRET);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("pilot.stats", () => {
  test("counts messages, tools, voice, items and errors; leaks no name, text, phone, hash or id", async () => {
    const t = convexTest(schema, modules);
    const hash = await senderHash(SECRET, PHONE);
    await t.mutation(internal.messages.ingest, {
      photonSpaceId: "chat-guid-pilot",
      photonMessageId: "p1",
      senderHash: hash,
      kind: "text",
      text: "@elf Grandma Rosalind wants a zebrafish kite",
      urls: [],
    });
    const { groupId, shareToken, memberId, messageId } = await t.run(async (ctx) => {
      const group = (await ctx.db.query("groups").first())!;
      const member = (await ctx.db.query("members").first())!;
      const message = (await ctx.db.query("messages").first())!;
      await ctx.db.patch("members", member._id, { displayName: "Rosalind" });
      await ctx.db.insert("agentRuns", {
        messageId: message._id,
        input: "zebrafish input",
        toolCalls: [{ name: "addWishlistItem", args: '{"title":"zebrafish kite"}', ok: true }],
        reply: "Saved",
        model: "m",
        latencyMs: 2400,
        createdAt: Date.now(),
      });
      await ctx.db.insert("wishlistItems", { groupId: group._id, forMemberId: member._id, addedByMemberId: member._id, title: "zebrafish kite", status: "open", createdAt: Date.now() });
      return { groupId: group._id, shareToken: group.shareToken, memberId: member._id, messageId: message._id };
    });

    const s = await t.query(internal.pilot.stats, { shareToken });
    expect(s).toMatchObject({
      messages: { total: 1, byKind: { text: 1 } },
      agent: { runs: 1, modelErrors: 0, medianReplyMs: 2400, tools: { addWishlistItem: 1 } },
      wishlist: { added: 1, byStatus: { open: 1 } },
      voiceNotes: { received: 0 },
    });
    const json = JSON.stringify(s);
    for (const secret of ["Rosalind", "zebrafish", PHONE, hash, groupId, memberId, messageId, shareToken]) expect(json).not.toContain(secret);

    // --since leaves out older rows; an unknown board link gives null.
    expect(await t.query(internal.pilot.stats, { shareToken, since: Date.now() + 1 })).toMatchObject({ messages: { total: 0 }, wishlist: { added: 0 } });
    expect(await t.query(internal.pilot.stats, { shareToken: "nope" })).toBeNull();
  });
});
