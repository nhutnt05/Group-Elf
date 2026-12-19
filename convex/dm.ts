// Inbound 1:1 messages. A DM space id contains the person's phone number, so
// it arrives here already sealed (lib/crypto.ts) and is only stored sealed,
// as an outbox target. Secret Santa reveals will use this path (inbound-first,
// docs/07 §3).
import { v } from "convex/values";
import { env, internalMutation } from "./_generated/server";
import { DEFAULT_APP_URL } from "./groups";
import { forgetMember } from "./members";
import { DM_GROUP_ONLY, DM_INTRO, FORGOT_NOTICE, privacyNotice, SANTA_NONE, santaRevealText } from "./lib/notices";
import { isSantaRequest, parseCommand } from "./lib/text";
import { revealsForSender } from "./santa";
import { enqueue } from "./outbox";

export const ingest = internalMutation({
  args: {
    photonMessageId: v.string(),
    senderHash: v.string(),
    sealedSpace: v.string(),
    text: v.optional(v.string()),
  },
  returns: v.object({ status: v.union(v.literal("duplicate"), v.literal("command"), v.literal("intro"), v.literal("santa")) }),
  handler: async (ctx, args) => {
    const seen = await ctx.db
      .query("dmEvents")
      .withIndex("by_photon_id", (q) => q.eq("photonMessageId", args.photonMessageId))
      .first();
    if (seen) return { status: "duplicate" as const };
    await ctx.db.insert("dmEvents", { photonMessageId: args.photonMessageId, senderHash: args.senderHash, createdAt: Date.now() });

    const reply = async (text: string) =>
      await enqueue(ctx, {
        target: { kind: "dm", sealed: args.sealedSpace },
        text,
        kind: "reply",
        dedupeKey: `dm:${args.photonMessageId}`,
      });

    // Secret Santa, inbound-first (docs/07 §3): the sender's own hash finds
    // their own assignments, so only the phone that drew can read the result.
    if (args.text && isSantaRequest(args.text)) {
      const reveals = await revealsForSender(ctx, args.senderHash);
      await reply(reveals.length ? santaRevealText(env.PUBLIC_APP_URL ?? DEFAULT_APP_URL, reveals) : SANTA_NONE);
      return { status: "santa" as const };
    }

    const command = args.text ? parseCommand(args.text, { requireMention: false }) : null;
    switch (command) {
      case "forget": {
        // In a DM, "forget me" forgets you in every group.
        const memberships = await ctx.db
          .query("members")
          .withIndex("by_sender", (q) => q.eq("senderHash", args.senderHash))
          .collect();
        for (const m of memberships) await forgetMember(ctx, m._id);
        await reply(FORGOT_NOTICE);
        return { status: "command" as const };
      }
      case "privacy":
        await reply(privacyNotice());
        return { status: "command" as const };
      case "stop":
      case "start":
        await reply(DM_GROUP_ONLY);
        return { status: "command" as const };
      default:
        await reply(DM_INTRO);
        return { status: "intro" as const };
    }
  },
});
