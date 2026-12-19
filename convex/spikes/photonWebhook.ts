// Gate G1 (Convex-native inbound). Day-1 spike, not product code.
// POST https://<deployment>.convex.site/photon/webhook
//
// Verifies the Spectrum signature, logs the delivery (ids masked), and hands
// off to Node actions so G2 (send) and G3 (voice bytes) run in the same flow.
// Stores nothing.
//
// Why not app.webhook(req, handler)? Doc: https://photon.codes/docs/spectrum-ts/webhooks.md
//   "The handler is invoked fire-and-forget — it runs after the HTTP response
//    is sent." A Convex isolate stops when the response returns, so the
//   handler would never run. Same finding in the @spectrum-ts/convex README:
//   "a Convex isolate is frozen the moment the response is returned."
import { env, httpAction } from "../_generated/server";
import { internal } from "../_generated/api";
import { verifySpectrumSignature } from "../lib/spectrumSignature";

type WireContent = {
  type: string;
  text?: string;
  id?: string;
  mimeType?: string;
  size?: number;
  content?: WireContent; // "reply" wraps what the person sent
};

type WirePayload = {
  event: string;
  space?: { id: string; platform: string; type?: "dm" | "group"; phone?: string };
  message?: {
    id: string;
    direction: string;
    sender?: { id: string };
    content: WireContent;
  };
};

function mask(id: string | undefined): string {
  if (!id) return "unknown";
  return id.length <= 6 ? "***" : `${id.slice(0, 4)}…${id.slice(-2)}`;
}

export const photonWebhook = httpAction(async (ctx, request) => {
  const secret = env.SPECTRUM_WEBHOOK_SECRET;
  if (!secret) return new Response("webhook secret not set", { status: 500 });

  const rawBody = new Uint8Array(await request.arrayBuffer());
  const check = await verifySpectrumSignature({
    secret,
    timestamp: request.headers.get("x-spectrum-timestamp"),
    signature: request.headers.get("x-spectrum-signature"),
    rawBody,
    nowSec: Math.floor(Date.now() / 1000),
  });
  if (!check.ok) {
    console.warn(`[G1] rejected: ${check.reason}`);
    return new Response(check.reason, { status: check.status });
  }

  let payload: WirePayload;
  try {
    payload = JSON.parse(new TextDecoder().decode(rawBody)) as WirePayload;
  } catch {
    return new Response("bad json", { status: 400 });
  }
  if (payload.event !== "messages" || !payload.space || !payload.message) {
    console.log(`[G1] ignored event ${payload.event}`);
    return new Response("ok", { status: 200 });
  }

  const { space, message } = payload;
  const content = message.content.type === "reply" && message.content.content
    ? message.content.content
    : message.content;

  // A group chat GUID is not personal data, so it is printed in full: you
  // need it for `npx convex run spikes/photonSend:send`. A DM id contains
  // the person's phone number, so it is masked.
  console.log(
    "[G1] delivery",
    JSON.stringify({
      webhookId: request.headers.get("x-spectrum-webhook-id"),
      messageId: message.id,
      spaceType: space.type,
      spaceId: space.type === "group" ? space.id : mask(space.id),
      line: mask(space.phone),
      senderId: mask(message.sender?.id),
      contentType: content.type,
      mimeType: content.mimeType,
      size: content.size,
    }),
  );

  // G3: voice note or audio file -> fetch bytes in a Node action.
  const isAudio = content.type === "voice" ||
    (content.type === "attachment" && content.mimeType?.startsWith("audio/"));
  if (isAudio && content.id) {
    await ctx.scheduler.runAfter(0, internal.spikes.photonSend.fetchVoice, {
      attachmentId: content.id,
      phone: space.phone,
    });
  }

  // G2: reply from a Convex Node action. DMs always; groups only when
  // addressed or for audio, so the spike doesn't spam a real family chat.
  const addressed = /\belf\b/i.test(content.text ?? "");
  if (space.type === "dm" || addressed || isAudio) {
    await ctx.scheduler.runAfter(0, internal.spikes.photonSend.send, {
      spaceId: space.id,
      text: `GroupElf spike (Convex): got a ${content.type} in a ${space.type ?? "space"} ✅`,
    });
  }

  return new Response("ok", { status: 200 });
});
