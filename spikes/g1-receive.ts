// Gate G1 (bridge path) + G2 (send from a plain Node process).
// Receives every inbound iMessage, prints space id / type / sender / content
// type, and replies once per message so you can see outbound work.
//
// Run:  npx -y tsx --env-file=spikes/.env.spike spikes/g1-receive.ts
// Then: text the Photon line from a DM, and from a GROUP chat that includes it.
//
// Docs:
//   https://photon.codes/docs/spectrum-ts/messages.md
//     "Every incoming message arrives through `app.messages` as a tuple
//      containing a Space and a Message."
//   https://photon.codes/docs/spectrum-ts/providers/imessage/connection-and-routing.md
//     "iMessage spaces carry a `type` field, either "dm" or "group", and a
//      `phone` field ... accessible through narrowing"
import { imessage } from "spectrum-ts/providers/imessage";
import { createApp, mask, stamp } from "./_shared";

const app = await createApp();
console.log(`[${stamp()}] G1 listening. Send a DM and a group message to the line. Ctrl+C to stop.`);

for await (const [space, message] of app.messages) {
  if (message.direction === "outbound") continue;

  const im = imessage(space);
  const content = message.content;
  console.log(
    JSON.stringify(
      {
        at: stamp(),
        platform: message.platform,
        spaceId: mask(space.id),
        spaceType: im.type, // "dm" | "group"
        line: mask(im.phone),
        senderId: mask(message.sender?.id),
        messageId: message.id,
        contentType: content.type,
        text: content.type === "text" ? content.text : undefined,
      },
      null,
      2,
    ),
  );

  // One short reply proves outbound from this process (G2 bridge fallback).
  try {
    await space.send(`GroupElf spike: got a ${content.type} in a ${im.type} ✅`);
    console.log(`[${stamp()}] replied in ${im.type}`);
  } catch (err) {
    console.error(`[${stamp()}] reply failed:`, err);
  }
}
