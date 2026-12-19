// "Should GroupElf answer this group message?" (docs/01 §3 step 4). Pure.
//
// Rules: mention → yes; voice note → yes; link → yes; otherwise only a clear
// actionable intent with confidence ≥ 0.7. The intent score is a keyword
// heuristic (EN/VI) — cheap, deterministic and testable; it replaces the
// optional LLM classifier, so ordinary chatter never costs a model call.
import { extractUrls, mentionsElf } from "./text";

export type RespondInput = { kind: "text" | "audio" | "image" | "other"; text?: string; urls: string[] };
export type RespondDecision = { respond: boolean; reason: "mention" | "voice" | "link" | "intent" | "chatter" | "empty" };

export const INTENT_THRESHOLD = 0.7;

const strip = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").toLowerCase();

// An amount someone could have paid: "1tr2", "500k", "$45", "200.000đ", "50 bucks", "45 usd".
const AMOUNT = /(?:[$€£]\s?\d|\d[\d.,]*\s?(?:k|tr|trieu|nghin|ngan|cu|ty|d|vnd|dong|usd|eur|bucks?|dollars?)\d*\b)/; // 1tr2, 2k5
const PAID = /\b(?:paid|pay|spent|bought|covered|tra|chi|mua|bao|ung|thanh toan)\b/;
const WISH = /\b(?:wants?|wish(?:es|list)?|would like|would love|dreams? of|muon|thich|uoc|can mua|xin)\b/;
const GIFT = /\b(?:gift|present|qua|tang)\b/;
const EVENT = /\b(?:dinner|lunch|party|meet|meeting|gathering|trip|bua|an toi|an trua|tiec|hop|gap|tu tap|di choi)\b/;
const WHEN = /\b(?:today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|christmas|\d{1,2}(?::\d{2})?\s?(?:am|pm|h|gio)|\d{1,2}\/\d{1,2}|hom nay|toi nay|ngay mai|mai|thu [2-7]|chu nhat|tuan sau|giang sinh|noel)\b/;
const BALANCE = /\b(?:who owes|owe|balances?|settle|split|ai no|no ai|chia tien|tinh tien|quyet toan)\b/;
const UNDO = /\b(?:undo|that was wrong|xoa khoan|nham roi|huy khoan)\b/;
const CLAIM = /\b(?:i'?ll (?:get|buy)|i got|claim|de (?:tao|toi|minh|em) mua|tao mua|toi mua|minh mua)\b/;

/** 0..1 confidence that a message (without a mention) asks GroupElf to do something. */
export function intentScore(text: string): number {
  const s = strip(text);
  let score = 0;
  if (AMOUNT.test(s) && PAID.test(s)) score = Math.max(score, 0.9);
  if (WISH.test(s) && (GIFT.test(s) || AMOUNT.test(s))) score = Math.max(score, 0.8);
  if (EVENT.test(s) && WHEN.test(s)) score = Math.max(score, 0.75);
  if (BALANCE.test(s)) score = Math.max(score, 0.75);
  if (CLAIM.test(s) && GIFT.test(s)) score = Math.max(score, 0.75);
  if (UNDO.test(s)) score = Math.max(score, 0.5); // only with a mention
  if (AMOUNT.test(s) && score === 0) score = 0.4;
  return score;
}

export function shouldRespond(msg: RespondInput): RespondDecision {
  const text = msg.text?.trim() ?? "";
  if (msg.kind === "audio") return { respond: true, reason: "voice" };
  if (!text) return { respond: false, reason: "empty" };
  if (mentionsElf(text)) return { respond: true, reason: "mention" };
  if (msg.urls.length > 0 || extractUrls(text).length > 0) return { respond: true, reason: "link" };
  if (intentScore(text) >= INTENT_THRESHOLD) return { respond: true, reason: "intent" };
  return { respond: false, reason: "chatter" };
}
