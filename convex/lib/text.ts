// Small text helpers for chat messages (docs/02 §2). Pure, no I/O.

export const MAX_REPLY_CHARS = 280;

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/giu;
const TRAILING_PUNCT = /[.,!?;:'")\]}>…]+$/u;

/** Unique http(s) URLs in order of appearance. "www." links get https://. */
export function extractUrls(text: string): string[] {
  const seen = new Set<string>();
  for (const match of text.matchAll(URL_RE)) {
    let url = match[0];
    // Keep a closing bracket that belongs to the URL, e.g. wiki/Foo_(bar).
    while (TRAILING_PUNCT.test(url)) {
      const last = url[url.length - 1];
      if (last === ")" && (url.match(/\(/g) ?? []).length >= url.match(/\)/g)!.length) break;
      url = url.slice(0, -1);
    }
    if (/^www\./i.test(url)) url = `https://${url}`;
    if (url.length > "https://".length) seen.add(url);
  }
  return [...seen];
}

// Whole words only: "elf" yes, "self"/"shelf"/"elves" no.
const ELF_RE = /(?<![\p{L}\p{N}_])(?:@?elf|@?groupelf|yêu tinh)(?![\p{L}\p{N}_])/iu;

/** True when the message addresses GroupElf: elf, @elf, groupelf, yêu tinh. */
export function mentionsElf(text: string): boolean {
  return ELF_RE.test(text.normalize("NFC"));
}

/**
 * Cuts a reply to at most `max` characters (Unicode code points, so emoji are
 * never split), ending with "…" when shortened.
 */
export function truncateReply(text: string, max: number = MAX_REPLY_CHARS): string {
  const chars = Array.from(text.trim());
  if (chars.length <= max) return chars.join("");
  return `${chars.slice(0, max - 1).join("").trimEnd()}…`;
}

export type Command = "stop" | "start" | "forget" | "privacy";

// Whole-message commands, English and Vietnamese (with or without accents).
const COMMANDS: Array<[Command, RegExp]> = [
  ["stop", /^(?:stop|dừng|dung|ngừng|ngung)$/u],
  ["start", /^(?:start|bật|bat|tiếp tục|tiep tuc)$/u],
  ["forget", /^(?:forget me|xoá tôi|xóa tôi|xoa toi|quên tôi|quen toi)$/u],
  ["privacy", /^(?:privacy|riêng tư|rieng tu|quyền riêng tư|quyen rieng tu)$/u],
];

const MENTION_EDGE = /^(?:@?elf|@?groupelf|yêu tinh)[\s,:!.-]*|[\s,:!.-]*(?:@?elf|@?groupelf|yêu tinh)$/u;

/**
 * Safety commands handled in code before the agent (docs/02 §4.1):
 * "@elf stop", "@elf dừng", "elf, forget me", "@elf xoá tôi", ...
 * In a group the message must address GroupElf; in a DM it need not.
 * The command must be the whole message, so "don't stop the music @elf" is not one.
 */
export function parseCommand(text: string, opts: { requireMention: boolean }): Command | null {
  let s = text.normalize("NFC").toLowerCase().trim();
  const mentioned = MENTION_EDGE.test(s);
  if (opts.requireMention && !mentioned) return null;
  s = s.replace(MENTION_EDGE, "").replace(/[\s!.?…]+$/u, "").replace(/\s+/g, " ").trim();
  for (const [cmd, re] of COMMANDS) if (re.test(s)) return cmd;
  return null;
}

/** A DM asking for your Secret Santa: "santa", "secret santa", "@elf santa", "ông già noel". */
export function isSantaRequest(text: string): boolean {
  const s = text.normalize("NFC").toLowerCase().trim().replace(MENTION_EDGE, "").replace(/[\s!.?…🎅]+$/u, "").trim();
  return /^(?:secret )?santa$|^(?:ông già noel|ong gia noel|bí mật santa)$/u.test(s);
}
