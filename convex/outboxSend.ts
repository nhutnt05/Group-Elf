"use node";
// Sends one outbox row through Photon (or, for the web demo chat, just marks
// it sent: the web chat reads it from the outbox). Claim → send → mark, so a row is sent
// at most once even if this action is scheduled twice.
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalAction } from "./_generated/server";
import { open } from "./lib/crypto";
import { sendText } from "./integrations/photon";
import { captureError } from "./integrations/sentry";

export const send = internalAction({
  args: { outboxId: v.id("outbox") },
  returns: v.null(),
  handler: async (ctx, { outboxId }) => {
    const row = await ctx.runMutation(internal.outbox.claim, { outboxId });
    if (!row) return null;
    if (row.web) {
      // Web chat channel: delivered by the webChat.feed query, not Photon.
      await ctx.runMutation(internal.outbox.markResult, { outboxId, ok: true });
      return null;
    }
    try {
      let spaceId: string;
      if (row.target.kind === "space") {
        spaceId = row.target.spaceId;
      } else {
        const secret = env.SENDER_HASH_SECRET;
        if (!secret) throw new Error("SENDER_HASH_SECRET is not set");
        spaceId = await open(secret, row.target.sealed);
      }
      await sendText(spaceId, row.text);
      await ctx.runMutation(internal.outbox.markResult, { outboxId, ok: true });
    } catch (err) {
      // Never log the target: a DM space id contains a phone number.
      const error = (err instanceof Error ? err.message : String(err)).slice(0, 500);
      console.error(`[outbox] send failed (attempt ${row.attempts}): ${error}`);
      await ctx.runMutation(internal.outbox.markResult, { outboxId, ok: false, error });
      // The error text may contain the target: Sentry gets the error type and ids only.
      await captureError(err, { where: "outbox.send", outboxId, attempt: row.attempts }, { keepMessage: false });
    }
    return null;
  },
});
