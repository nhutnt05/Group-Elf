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
