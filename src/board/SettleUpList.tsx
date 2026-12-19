import { formatAmount } from "@/lib/format";
import { useBoard } from "./context";

/** The fewest payments that make everyone even ("Minh → Lan 340,000₫"). */
export function SettleUpList({ transfers }: { transfers: Array<{ from: string; to: string; amountMinor: number }> }) {
  const { currency, locale } = useBoard();
  if (transfers.length === 0) return <p className="text-sm text-frost">Everyone is even.</p>;
  return (
    <ul className="divide-y divide-night-700 overflow-hidden rounded-2xl bg-night-800">
      {transfers.map((t) => (
        <li key={`${t.from}>${t.to}`} className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="text-cream">
            {t.from} <span aria-label="pays">→</span> {t.to}
          </span>
          <span className="tabular font-semibold text-cream">{formatAmount(t.amountMinor, currency, locale)}</span>
        </li>
      ))}
    </ul>
  );
}
