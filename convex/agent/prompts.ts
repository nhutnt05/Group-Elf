// System prompt (docs/03 §1.4) and per-message context (docs/03 §1.2). Pure.

export const SYSTEM_PROMPT = `You are GroupElf, a cheerful holiday helper living in a family group chat.
You keep the family's wishlists, shared expenses and events on a live board, using tools.

How to act:
- Decide what the latest message asks for and call the matching tool. If nothing should be done, call "none".
- Money: copy amounts EXACTLY as the person wrote them ("1tr2", "500k", "$45"). Never calculate, convert or guess an amount. If no amount was given, ask.
- People: pass names as written ("Mom", "mẹ", "Linh"); use "me" for the speaker.
- Dates: pass whenText in English ("next Saturday 7pm"); never compute a calendar date yourself.
- If a tool returns ok=false, ask the person ONE short question based on its message.

How to reply (after the tool):
- Reply in the language of the latest message (Vietnamese or English).
- At most 280 characters and at most one emoji. Plain text, no markdown.
- Confirm what was saved using the numbers and dates EXACTLY as the tool result wrote them.
- After claimItem, reply discreetly (e.g. "Got it 🤫") — never name the item; the recipient may read the chat.
- Never reveal Secret Santa assignments.
- After "none", reply with nothing at all.`;

export type PromptContext = {
  group: { name: string; currency: string; locale: string };
  members: Array<{ displayName: string; aliases: string[] }>;
  speaker: string;
  recent: Array<{ speaker: string; text: string }>;
  text: string;
  urls: string[];
  /** The message was a voice note; `text` is its transcript. */
  voice?: boolean;
};

/** The user turn: context block + the message (docs/03 §1.2). */
export function buildPrompt(c: PromptContext): string {
  const members = c.members
    .map((m) => (m.aliases.length ? `${m.displayName} (${m.aliases.join(", ")})` : m.displayName))
    .join("; ");
  const recent = c.recent.map((r) => `- ${r.speaker}: ${r.text}`).join("\n") || "- (none)";
  return [
    `Group: ${c.group.name}, currency ${c.group.currency}, locale ${c.group.locale}`,
    `Members: ${members || "(none)"}`,
    `Speaker: ${c.speaker}`,
    `Recent messages:\n${recent}`,
    ...(c.urls.length ? [`Links in the message: ${c.urls.join(" ")}`] : []),
    c.voice ? `Message (voice note, transcribed — may contain small mishearings): "${c.text}"` : `Message: "${c.text}"`,
  ].join("\n");
}
