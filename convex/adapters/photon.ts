"use node";
// Photon (spectrum-ts) — outbound. docs/03 §2, docs/07 §2.
// There is no HTTP send endpoint; the SDK talks gRPC, so this runs in a Node
// action. Credentials SPECTRUM_PROJECT_ID / SPECTRUM_PROJECT_SECRET are read
// from the deployment env by Spectrum itself.
// Doc: https://photon.codes/docs/spectrum-ts/providers/imessage/connection-and-routing.md
//   "To look up an existing conversation by its chat GUID, use space.get(id)"
import { Spectrum } from "spectrum-ts";
import { imessage } from "spectrum-ts/providers/imessage";

type App = Awaited<ReturnType<typeof Spectrum>>;

// One instance per Node process, reused on warm invocations (pattern from the
// @spectrum-ts/convex sender). Reset on failure so a broken connection heals.
let appPromise: Promise<App> | undefined;

async function getApp(): Promise<App> {
  appPromise ??= Spectrum({ providers: [imessage.config()] });
  try {
    return await appPromise;
  } catch (err) {
    appPromise = undefined;
    throw err;
  }
}

export async function sendText(spaceId: string, text: string): Promise<void> {
  const app = await getApp();
  try {
    const space = await imessage(app).space.get(spaceId);
    await space.send(text);
  } catch (err) {
    appPromise = undefined;
    await app.stop().catch(() => undefined);
    throw err;
  }
}

export const TYPING_TIMEOUT_MS = 3000;

/**
 * Typing indicator while the agent works (docs/03 §2). Doc:
 * https://photon.codes/docs/spectrum-ts/content/typing-indicators.md
 *   "space.startTyping(), space.stopTyping() ... are sugar over space.send(typing(...))"
 *   "Platforms without a typing-indicator API silently no-op."
 * Best effort: never throws and waits at most 3 s, so a slow or missing
 * Photon connection never delays or breaks the reply.
 */
export async function setTyping(spaceId: string, on: boolean): Promise<boolean> {
  const attempt = (async () => {
    const app = await getApp();
    const space = await imessage(app).space.get(spaceId);
    await (on ? space.startTyping() : space.stopTyping());
    return true;
  })();
  const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), TYPING_TIMEOUT_MS));
  try {
    return await Promise.race([attempt, timeout]);
  } catch (err) {
    console.warn(`[photon] typing ${on ? "start" : "stop"} failed: ${(err instanceof Error ? err.message : String(err)).slice(0, 120)}`);
    return false;
  } finally {
    attempt.catch(() => undefined); // a late failure after the timeout is not an unhandled rejection
  }
}

/**
 * Voice note / attachment bytes. Webhooks carry only the id; the bytes come
 * from the provider. Doc: https://photon.codes/docs/webhooks/events.md
 *   "hand the `id` to the provider's `getAttachment`": im.getAttachment(content.id, space.phone)
 * (Same call as the Day-1 G3 spike.) Returns null if Photon doesn't know the id.
 */
export async function readAttachment(
  attachmentId: string,
  line?: string,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; mimeType: string } | null> {
  const app = await getApp();
  try {
    const att = await imessage(app).getAttachment(attachmentId, line);
    if (!att) return null;
    return { bytes: new Uint8Array(await att.read()), mimeType: att.mimeType };
  } catch (err) {
    appPromise = undefined;
    await app.stop().catch(() => undefined);
    throw err;
  }
}
