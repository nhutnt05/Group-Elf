import { formatAmount } from "@/lib/format";
import { useBoard } from "./context";

/** The fewest payments that make everyone even ("Leo → Emma $34.50"). */
export function SettleUpList({ transfers }: { transfers: Array<{ from: string; to: string; amountMinor: number }> }) {
  const { currency, locale } = useBoard();
  if (transfers.length === 0) return <p className="text-sm text-sub">Everyone is even.</p>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
      {transfers.map((t) => (
        <li key={`${t.from}>${t.to}`} className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="text-ink">
            {t.from} <span aria-label="pays">→</span> {t.to}
          </span>
          <span className="tabular font-semibold text-ink">{formatAmount(t.amountMinor, currency, locale)}</span>
        </li>
      ))}
    </ul>
  );
}
