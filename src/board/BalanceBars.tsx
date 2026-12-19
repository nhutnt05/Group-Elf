import { formatAmount } from "@/lib/format";
import { useBoard } from "./context";

/** Per-person net: bars grow right (green, is owed) or left (red, owes) from the middle. */
export function BalanceBars({ nets }: { nets: Array<{ name: string; netMinor: number }> }) {
  const { currency, locale } = useBoard();
  const max = Math.max(1, ...nets.map((n) => Math.abs(n.netMinor)));
  return (
    <ul className="space-y-3">
      {nets.map((n) => {
        const owed = n.netMinor > 0;
        const pct = (Math.abs(n.netMinor) / max) * 50;
        return (
          <li key={n.name}>
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-medium text-cream">{n.name}</span>
              <span className={`tabular ${owed ? "text-pine" : "text-holly"}`}>
                {owed ? "is owed " : "owes "}
                {formatAmount(Math.abs(n.netMinor), currency, locale)}
              </span>
            </div>
            <div className="relative mt-1 h-2 rounded-full bg-night-800" aria-hidden>
              <span className="absolute inset-y-0 left-1/2 w-px bg-night-700" />
              <span
                className={`absolute inset-y-0 rounded-full ${owed ? "left-1/2 bg-pine" : "right-1/2 bg-holly"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
