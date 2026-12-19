// Gate G5: can GroupElf talk to one group member privately (Secret Santa)?
// Tests two ways:
//   A) bot-initiated: someone types "dm me" in the GROUP; the bot opens a DM
//      with that sender via im.user(senderId) + im.space.create(user).
//   B) inbound-first: the member DMs the line "santa"; the bot answers in that
//      DM. Also prints whether the same sender id shows up in group and DM,
//      which is what lets senderHash link a DM to a group member.
//
// Run:  npx -y tsx --env-file=spikes/.env.spike spikes/g5-dm.ts
//
// Docs:
//   https://photon.codes/docs/spectrum-ts/providers/imessage/connection-and-routing.md
//     "Resolve users by phone number or email, then create a space with
//      `space.create(...)`" ... "DM creation works with the cloud package."
//   https://photon.codes/docs/best-practices/imessage-deliverability.md
//     "Inbound-first integrations never surface the "Report Junk" banner"
//     "50 new conversations per line per day"
import { imessage } from "spectrum-ts/providers/imessage";
import { createApp, mask, stamp } from "./_shared";

const app = await createApp();
const platform = imessage(app);
const seenInGroup = new Set<string>();
console.log(`[${stamp()}] G5 listening. In the group type "dm me"; in a DM type "santa". Ctrl+C to stop.`);

for await (const [space, message] of app.messages) {
  if (message.direction === "outbound") continue;
  if (message.content.type !== "text") continue;
  const text = message.content.text.trim().toLowerCase();
  const im = imessage(space);
  const senderId = message.sender?.id;
  if (!senderId) continue;

  if (im.type === "group") {
    seenInGroup.add(senderId);
    if (text.includes("dm me")) {
      console.log(`[${stamp()}] A) opening DM with ${mask(senderId)}`);
      try {
        const user = await platform.user(senderId);
        const dm = await platform.space.create(user);
        await dm.send("🎅 GroupElf spike: this is a private test message.");
        console.log(`[${stamp()}] A) sent. dm space id ${mask(dm.id)}`);
      } catch (err) {
        console.error(`[${stamp()}] A) failed:`, err);
      }
    }
  } else if (text.includes("santa")) {
    console.log(
      `[${stamp()}] B) DM from ${mask(senderId)}; same id seen in group: ${seenInGroup.has(senderId)}`,
    );
    await space.send("🎅 GroupElf spike: you'd get your Secret Santa here.");
  }
}
