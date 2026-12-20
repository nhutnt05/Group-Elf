// Event dates (docs/03 §1.3 addEvent). Pure.
//
// The model passes `whenText` in ENGLISH ("next Saturday 7pm", "Dec 24 7pm"):
// chrono-node's Vietnamese parser misreads common phrases (Day 2 test:
// "thứ 7 tuần sau 7 giờ tối" → "7 weeks later"), so the tool asks the model
// to translate the date words; code still does all date arithmetic.
import * as chrono from "chrono-node";

const WEEK_MS = 7 * 24 * 60 * 60_000;

export type WhenResult = { ok: true; startsAt: number; text: string } | { ok: false; reason: "none" | "ambiguous" | "past" };

/** Minutes east of UTC for `timeZone` at `nowMs` (Asia/Ho_Chi_Minh → 420). */
export function tzOffsetMinutes(nowMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(nowMs));
  const n = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const asUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"));
  return Math.round((asUtc - (nowMs - (nowMs % 60_000))) / 60_000);
}

/**
 * Parses `whenText` in the group's timezone, always forward in time.
 * A date without a known day ("at 7pm", "tonight-ish") is ambiguous → ask.
 */
export function parseWhen(whenText: string, nowMs: number, timeZone: string): WhenResult {
  const [result] = chrono.casual.parse(
    whenText,
    { instant: new Date(nowMs), timezone: tzOffsetMinutes(nowMs, timeZone) },
    { forwardDate: true },
  );
  if (!result) return { ok: false, reason: "none" };
  const start = result.start;
  const dayKnown = start.isCertain("day") || start.isCertain("weekday");
  if (!dayKnown) return { ok: false, reason: "ambiguous" };
  let startsAt = start.date().getTime();
  // chrono 2.10's forwardDate compares a timezone-shifted reference with the
  // real instant, so on a UTC host (Convex, CI) "Saturday 6pm" said on a
  // Saturday at noon in UTC+7 jumps a week ahead. A bare weekday means the
  // nearest one still ahead; "next Saturday" keeps chrono's answer.
  if (!start.isCertain("day") && start.isCertain("weekday") && !/\b(next|last)\b/i.test(result.text)) {
    while (startsAt - WEEK_MS >= nowMs) startsAt -= WEEK_MS;
  }
  // Same day earlier than now (e.g. "today 8am" at noon) is a past event.
  if (startsAt < nowMs - 60 * 60_000) return { ok: false, reason: "past" };
  return { ok: true, startsAt, text: result.text };
}
