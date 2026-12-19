// Display formatting only. Money stays integer minor units everywhere; this
// file is where it becomes text (Intl, per group currency and locale).
export { formatAmount } from "../../convex/lib/money";

const LOCALES: Record<string, string> = { en: "en-US", vi: "vi-VN" };
export const intlLocale = (locale: string) => LOCALES[locale] ?? locale;

export function formatDateTime(ms: number, locale: string, timeZone: string) {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(ms);
}

export function formatRelative(ms: number, now: number, locale: string) {
  const rtf = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: "auto" });
  const s = Math.round((ms - now) / 1000);
  if (Math.abs(s) < 60) return rtf.format(s, "second");
  const m = Math.round(s / 60);
  if (Math.abs(m) < 60) return rtf.format(m, "minute");
  const h = Math.round(m / 60);
  if (Math.abs(h) < 24) return rtf.format(h, "hour");
  return rtf.format(Math.round(h / 24), "day");
}

export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = (w: string) => [...w][0] ?? "";
  const letters = words.length > 1 ? first(words[0]) + first(words[words.length - 1]) : first(words[0] ?? "?");
  return letters.toUpperCase();
}

/** localStorage can throw (Safari private mode, blocked storage): never let it break the board. */
export const store = {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string | null) {
    try {
      if (value === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, value);
    } catch {
      /* storage unavailable: the choice lasts for this visit only */
    }
  },
};

/** A .ics file for one event (docs/04 §2 "Add to calendar"). Times in UTC. */
export function icsFor(e: { id: string; title: string; startsAt: number; location?: string }) {
  const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GroupElf//Board//EN",
    "BEGIN:VEVENT",
    `UID:${e.id}@groupelf`,
    `DTSTAMP:${stamp(Date.now())}`,
    `DTSTART:${stamp(e.startsAt)}`,
    `DTEND:${stamp(e.startsAt + 2 * 60 * 60 * 1000)}`,
    `SUMMARY:${esc(e.title)}`,
    ...(e.location ? [`LOCATION:${esc(e.location)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
