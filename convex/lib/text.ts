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
