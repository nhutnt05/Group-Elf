// POST /photon/webhook — Photon (Spectrum) inbound. docs/01 §3, docs/07 §2.
//
// 1. Verify the signature over the raw body (lib/spectrumSignature.ts).
// 2. Parse the wire JSON (lib/photonPayload.ts).
// 3. Hash the sender id here, so a phone number never reaches the database;
//    seal a DM space id for the same reason.
// 4. Store via an internal mutation BEFORE answering 200. If storing fails we
//    answer 500 and Photon retries (deliveries are at-least-once, and ingest
//    is idempotent on the message id).
// Not app.webhook(): its handler runs after the response, when Convex has
// already stopped this function.
import { internal } from "../_generated/api";
import { env, httpAction } from "../_generated/server";
import { seal, senderHash } from "../lib/crypto";
import { type WirePayload, parsePayload } from "../lib/photonPayload";
import { verifySpectrumSignature } from "../lib/spectrumSignature";

export const photonWebhook = httpAction(async (ctx, request) => {
  const webhookSecret = env.SPECTRUM_WEBHOOK_SECRET;
  const hashSecret = env.SENDER_HASH_SECRET;
  if (!webhookSecret || !hashSecret) {
    console.error("[photon] SPECTRUM_WEBHOOK_SECRET or SENDER_HASH_SECRET is not set");
    return new Response("not configured", { status: 500 });
  }

  const rawBody = new Uint8Array(await request.arrayBuffer());
  const check = await verifySpectrumSignature({
    secret: webhookSecret,
    timestamp: request.headers.get("x-spectrum-timestamp"),
    signature: request.headers.get("x-spectrum-signature"),
    rawBody,
    nowSec: Math.floor(Date.now() / 1000),
  });
  if (!check.ok) {
    console.warn(`[photon] rejected: ${check.reason}`);
    return new Response(check.reason, { status: check.status });
  }

  let payload: WirePayload;
  try {
    payload = JSON.parse(new TextDecoder().decode(rawBody)) as WirePayload;
  } catch {
    return new Response("bad json", { status: 400 });
  }

  const parsed = parsePayload(payload);
  if (!parsed.ok) return new Response("ok", { status: 200 }); // reactions, read receipts, unknown types
  const msg = parsed.inbound;

  try {
    const hash = await senderHash(hashSecret, msg.senderId);
    if (msg.isDm) {
      const result = await ctx.runMutation(internal.dm.ingest, {
        photonMessageId: msg.messageId,
        senderHash: hash,
        sealedSpace: await seal(hashSecret, msg.spaceId),
        text: msg.text,
      });
      console.log(`[photon] dm ${msg.kind} → ${result.status}`);
    } else {
      const result = await ctx.runMutation(internal.messages.ingest, {
        photonSpaceId: msg.spaceId,
        photonMessageId: msg.messageId,
        senderHash: hash,
        kind: msg.kind,
        text: msg.text,
        urls: msg.urls,
        attachment: msg.attachment ? { ...msg.attachment, line: msg.line } : undefined,
      });
      console.log(`[photon] group ${msg.kind} → ${result.status}`);
    }
  } catch (err) {
    console.error(`[photon] ingest failed: ${err instanceof Error ? err.message : String(err)}`);
    return new Response("ingest failed", { status: 500 });
  }
  return new Response("ok", { status: 200 });
});
