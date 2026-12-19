// Gate G3: do voice notes arrive with downloadable bytes?
// Records the voice note's metadata, reads the bytes two ways, and saves the
// file to spikes/out/ (gitignored) so you can play it.
//
// Run:  npx -y tsx --env-file=spikes/.env.spike spikes/g3-voice.ts
// Then: send a recorded voice message to the line (DM first, then the group).
//
// Docs:
//   https://photon.codes/docs/spectrum-ts/messages.md  (case "voice")
//   https://photon.codes/docs/spectrum-ts/content/voice.md
//     "`read()` | `() => Promise<Buffer>` | Materialize the bytes."
//   https://photon.codes/docs/webhooks/events.md  (webhook path)
//     "To pull the bytes, run a spectrum-ts instance ... and hand the `id` to
//      the provider's `getAttachment`" -> im.getAttachment(content.id, space.phone)
import { mkdir, writeFile } from "node:fs/promises";
import { imessage } from "spectrum-ts/providers/imessage";
import { createApp, mask, stamp } from "./_shared";

const app = await createApp();
const platform = imessage(app);
await mkdir("spikes/out", { recursive: true });
console.log(`[${stamp()}] G3 listening for voice notes. Ctrl+C to stop.`);

for await (const [space, message] of app.messages) {
  if (message.direction === "outbound") continue;
  const content = message.content;
  if (content.type !== "voice" && content.type !== "attachment") {
    console.log(`[${stamp()}] skip ${content.type}`);
    continue;
  }
  if (content.type === "attachment" && !content.mimeType.startsWith("audio/")) {
    console.log(`[${stamp()}] skip non-audio attachment ${content.mimeType}`);
    continue;
  }

  const im = imessage(space);
  const meta = {
    at: stamp(),
    spaceType: im.type,
    senderId: mask(message.sender?.id),
    contentType: content.type,
    id: content.id,
    name: content.name,
    mimeType: content.mimeType,
    size: content.size,
  };
  console.log("voice metadata:", JSON.stringify(meta, null, 2));

  // Path A: bytes straight from the streamed message (bridge path).
  const bytesA = await content.read();
  console.log(`path A content.read(): ${bytesA.length} bytes`);

  // Path B: bytes by id, the way a webhook consumer would get them (Convex path).
  if (content.id) {
    const att = await platform.getAttachment(content.id, im.phone);
    const bytesB = att ? await att.read() : undefined;
    console.log(`path B getAttachment(id).read(): ${bytesB ? bytesB.length : "undefined"} bytes`);
  }

  const ext = (content.name ?? "voice.caf").split(".").pop();
  const file = `spikes/out/${Date.now()}.${ext}`;
  await writeFile(file, bytesA);
  console.log(`saved ${file}`);
  await space.send(`GroupElf spike: got ${bytesA.length} bytes of ${content.mimeType} 🎙️`);
}
