"use node";
// Gates G2 (send from a Convex Node action) and G3 (voice bytes by id).
// Day-1 spike, not product code.
//
// Docs:
//   https://photon.codes/docs/webhooks/events.md
//     "There is no public HTTP send-message endpoint ... to reply, run a
//      separate SDK instance" and "hand the `id` to the provider's
//      `getAttachment`": im.getAttachment(content.id, space.phone)
//   https://photon.codes/docs/spectrum-ts/providers/imessage/connection-and-routing.md
//     "To look up an existing conversation by its chat GUID, use space.get(id)"
//   @spectrum-ts/convex README (npm): sends use gRPC from a Node action and
//     need the gRPC peers marked external in convex.json, plus a file that
//     imports them (convex/integrations/grpcPeers.ts). "node.externalPackages is not
//     honoured by the anonymous local backend ... Use a cloud dev deployment
//     to test sends."
import { v } from "convex/values";
import { Spectrum } from "spectrum-ts";
import { imessage } from "spectrum-ts/providers/imessage";
import { internalAction } from "../_generated/server";

async function withApp<T>(fn: (app: Awaited<ReturnType<typeof Spectrum>>) => Promise<T>): Promise<T> {
  // Reads SPECTRUM_PROJECT_ID / SPECTRUM_PROJECT_SECRET from the deployment env.
  const app = await Spectrum({ providers: [imessage.config()] });
  try {
    return await fn(app);
  } finally {
    await app.stop();
  }
}

export const send = internalAction({
  args: { spaceId: v.string(), text: v.string() },
  returns: v.object({ ok: v.boolean(), ms: v.number(), error: v.optional(v.string()) }),
  handler: async (_ctx, { spaceId, text }) => {
    const started = Date.now();
    try {
      await withApp(async (app) => {
        const space = await imessage(app).space.get(spaceId);
        await space.send(text);
      });
      console.log(`[G2] sent in ${Date.now() - started} ms`);
      return { ok: true, ms: Date.now() - started };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      console.error(`[G2] send failed: ${error}`);
      return { ok: false, ms: Date.now() - started, error };
    }
  },
});

export const fetchVoice = internalAction({
  args: { attachmentId: v.string(), phone: v.optional(v.string()) },
  returns: v.object({
    found: v.boolean(),
    size: v.optional(v.number()),
    mimeType: v.optional(v.string()),
    storageId: v.optional(v.id("_storage")),
    ms: v.number(),
    error: v.optional(v.string()),
  }),
  handler: async (ctx, { attachmentId, phone }) => {
    const started = Date.now();
    try {
      const result = await withApp(async (app) => {
        const att = await imessage(app).getAttachment(attachmentId, phone);
        if (!att) return null;
        const bytes = await att.read();
        // Proves the bytes can go to Convex storage, where AssemblyAI will read them.
        const storageId = await ctx.storage.store(new Blob([new Uint8Array(bytes)], { type: att.mimeType }));
        return { size: bytes.length, mimeType: att.mimeType, storageId };
      });
      const ms = Date.now() - started;
      if (!result) {
        console.warn(`[G3] attachment not found`);
        return { found: false, ms };
      }
      console.log(`[G3] ${result.size} bytes of ${result.mimeType} stored as ${result.storageId} in ${ms} ms`);
      return { found: true, ...result, ms };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      console.error(`[G3] fetch failed: ${error}`);
      return { found: false, ms: Date.now() - started, error };
    }
  },
});
