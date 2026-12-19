import { formatAmount, formatDateTime } from "@/lib/format";
import { useBoard } from "./context";

type Expense = { id: string; description: string; amountMinor: number; paidBy: string; splitCount: number; createdAt: number };

export function ExpenseTable({ expenses, fresh }: { expenses: Expense[]; fresh: Set<string> }) {
  const { currency, locale, timezone } = useBoard();
  return (
    <ul className="-mx-3 space-y-1">
      {expenses.map((e) => (
        <li
          key={e.id}
          className={`flex items-start justify-between gap-3 rounded-xl px-3 py-2.5 ${fresh.has(e.id) ? "animate-glow motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2" : ""}`}
        >
          <div className="min-w-0">
            <p className="truncate font-medium text-cream">{e.description}</p>
            <p className="text-xs text-frost">
              {e.paidBy} paid, split {e.splitCount} ways, {formatDateTime(e.createdAt, locale, timezone)}
            </p>
          </div>
          <span className="tabular shrink-0 font-semibold text-cream">{formatAmount(e.amountMinor, currency, locale)}</span>
        </li>
      ))}
    </ul>
  );
}
