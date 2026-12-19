import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { formatAmount } from "@/lib/format";
import { useBoard } from "./context";

const W = 96;
const H = 28;

/** Price over time from priceSnapshots (docs/04 §2). Needs two prices to draw. */
export function PriceSparkline({ itemId }: { itemId: Id<"wishlistItems"> }) {
  const { shareToken, currency, locale } = useBoard();
  const history = useQuery(api.board.priceHistory, { shareToken, itemId });
  const points = (history ?? []).filter((p): p is typeof p & { priceMinor: number } => p.priceMinor !== undefined);
  if (points.length < 2) return null;

  const prices = points.map((p) => p.priceMinor);
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  const span = hi - lo || 1;
  const xy = points.map((p, i) => [(i / (points.length - 1)) * (W - 4) + 2, H - 3 - ((p.priceMinor - lo) / span) * (H - 6)]);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const [lx, ly] = xy[xy.length - 1];
  const sources = new Set(points.map((p) => p.source).filter(Boolean));
  const fmt = (m: number) => formatAmount(m, currency, locale);

  return (
    <figure className="flex items-center gap-2">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Price history: from ${fmt(prices[0])} to ${fmt(prices[prices.length - 1])}, lowest ${fmt(lo)}`}>
        <path d={d} fill="none" stroke="#94A3B8" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={lx} cy={ly} r="2.5" fill={prices[prices.length - 1] <= lo ? "#16A34A" : "#1E293B"} />
      </svg>
      <figcaption className="text-[11px] leading-tight text-ink/60" title="Where the prices came from">
        {[...sources].join(" + ")}
      </figcaption>
    </figure>
  );
}
