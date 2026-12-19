// Quiet hours (docs/02 §4.1): proactive messages (price alerts, digests)
// that fall inside quietStartHour–quietEndHour in the group's timezone wait
// until quietEndHour. Direct replies are never deferred. Pure, no I/O.

export function localClock(nowMs: number, timeZone: string): { hour: number; minute: number; second: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(nowMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { hour: get("hour"), minute: get("minute"), second: get("second") };
}

export function isQuiet(hour: number, startHour: number, endHour: number): boolean {
  if (startHour === endHour) return false; // no quiet window
  return startHour < endHour ? hour >= startHour && hour < endHour : hour >= startHour || hour < endHour;
}

/**
 * Earliest time a proactive message may go out: `nowMs` itself, or the next
 * `endHour:00` local time when `nowMs` is inside the quiet window.
 * (Ignores a DST jump inside the window; Vietnam has no DST.)
 */
export function deferForQuietHours(nowMs: number, timeZone: string, startHour: number, endHour: number): number {
  const { hour, minute, second } = localClock(nowMs, timeZone);
  if (!isQuiet(hour, startHour, endHour)) return nowMs;
  const minutesUntilEnd = (endHour * 60 - (hour * 60 + minute) + 24 * 60) % (24 * 60);
  const startOfMinute = nowMs - second * 1000 - (nowMs % 1000);
  return startOfMinute + minutesUntilEnd * 60_000;
}
