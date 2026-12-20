import { useEffect, useState } from "react";
import { formatRelative } from "@/lib/format";
import { useBoard } from "./context";

type Row = { id: string; icon: string; text: string; createdAt: number };

/** Live feed: what the chat just did. New rows slide in with a gold glow. */
export function ActivityFeed({ rows, fresh }: { rows: Row[]; fresh: Set<string> }) {
  const { locale } = useBoard();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <ol className="space-y-2" aria-live="polite">
      {rows.map((r) => (
        <li
          key={r.id}
          className={`flex items-start gap-3 rounded-2xl bg-surface px-3.5 py-3 ring-1 ring-line ${fresh.has(r.id) ? "animate-glow motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-3 motion-safe:duration-500" : ""}`}
        >
          <span aria-hidden className="text-lg leading-6">
            {r.icon}
          </span>
          <p className="min-w-0 flex-1 text-sm leading-6 text-ink">{r.text}</p>
          <time dateTime={new Date(r.createdAt).toISOString()} className="shrink-0 text-xs leading-6 text-sub">
            {formatRelative(r.createdAt, now, locale)}
          </time>
        </li>
      ))}
    </ol>
  );
}
