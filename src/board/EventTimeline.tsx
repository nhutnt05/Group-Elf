import { formatDateTime, icsFor } from "@/lib/format";
import { useBoard } from "./context";

type Event = { id: string; title: string; startsAt: number; location?: string };

function download(e: Event) {
  const url = URL.createObjectURL(new Blob([icsFor(e)], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${e.title.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40) || "event"}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Upcoming events, soonest first, on a vertical line. */
export function EventTimeline({ events, fresh }: { events: Event[]; fresh: Set<string> }) {
  const { locale, timezone } = useBoard();
  return (
    <ol className="relative ml-2 border-l border-line">
      {events.map((e) => (
        <li key={e.id} className={`relative pb-6 pl-5 last:pb-0 ${fresh.has(e.id) ? "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-left-2" : ""}`}>
          <span aria-hidden className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-holly ring-4 ring-canvas" />
          <p className="tabular text-sm font-medium text-sub">{formatDateTime(e.startsAt, locale, timezone)}</p>
          <h3 className="mt-0.5 text-lg font-semibold text-ink">{e.title}</h3>
          {e.location && <p className="text-sm text-sub">{e.location}</p>}
          <button
            type="button"
            onClick={() => download(e)}
            className="mt-2 rounded-full border border-line px-3 py-1 text-xs text-ink hover:border-ink/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
          >
            Add to calendar
          </button>
        </li>
      ))}
    </ol>
  );
}
