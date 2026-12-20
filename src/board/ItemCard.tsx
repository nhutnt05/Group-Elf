import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { formatAmount } from "@/lib/format";
import { useBoard } from "./context";
import { PriceSparkline } from "./PriceSparkline";

export type BoardItem = {
  id: Id<"wishlistItems">;
  title: string;
  notes?: string;
  url?: string;
  imageUrl?: string;
  budgetMinor?: number;
  priceMinor?: number;
  inStock?: boolean;
  status: "open" | "claimed" | "bought";
  claimedByMe: boolean;
  claimedByName?: string;
  dropPercent?: number;
  simulated: boolean;
  watched: boolean;
  source: "voice" | "link" | "text";
};

const SOURCE = {
  voice: { icon: "🎙️", label: "Added by voice note" },
  link: { icon: "🔗", label: "Added from a link" },
  text: { icon: "💬", label: "Added in the chat" },
} as const;

const STATUS = {
  open: { text: "Open", cls: "bg-canvas text-sub ring-1 ring-line" },
  claimed: { text: "Claimed", cls: "bg-holly text-white" },
  bought: { text: "Bought", cls: "bg-pine text-white" },
} as const;

/** A wish as a paper gift tag hanging on a red string. */
export function ItemCard({ item, recipientId, isNew }: { item: BoardItem; recipientId: Id<"members">; isNew: boolean }) {
  const { shareToken, currency, locale, me } = useBoard();
  const claim = useMutation(api.board.claimFromBoard);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fmt = (m: number) => formatAmount(m, currency, locale);
  const source = SOURCE[item.source];
  const status = item.claimedByMe ? { text: "You're getting this", cls: "bg-holly text-white" } : STATUS[item.status];
  const canClaim = item.status === "open" && me !== null && me !== recipientId;

  const onClaim = async () => {
    setBusy(true);
    try {
      const r = await claim({ shareToken, memberId: me!, itemId: item.id });
      setNote(r.message);
    } catch {
      setNote("Couldn't reach the board. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="flex flex-col items-center [filter:drop-shadow(0_1px_1px_rgb(17_19_24/0.06))_drop-shadow(0_10px_18px_rgb(17_19_24/0.08))]">
      <span aria-hidden className="h-4 w-px bg-holly" />
      <article
        className={`gift-tag w-full rounded-b-2xl bg-surface px-4 pb-4 pt-8 text-ink ${isNew ? "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-3 motion-safe:duration-500 animate-glow" : ""}`}
      >
        <div className="flex gap-3">
          {item.imageUrl && (
            <img
              src={item.imageUrl}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-16 w-16 shrink-0 rounded-xl bg-canvas object-cover"
            />
          )}
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold leading-snug">
              {item.url ? (
                <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="-my-1 inline-block py-1 underline decoration-ink/25 underline-offset-2 hover:decoration-holly">
                  {item.title}
                </a>
              ) : (
                item.title
              )}
            </h3>
            {item.notes && <p className="mt-0.5 text-sm text-ink/70">{item.notes}</p>}
          </div>
          <span title={source.label} className="shrink-0 text-sm" aria-label={source.label}>
            {source.icon}
          </span>
        </div>

        {(item.priceMinor !== undefined || item.budgetMinor !== undefined) && (
          <div className="mt-3 flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
            <div>
              {item.priceMinor !== undefined && (
                <p className="tabular text-xl font-bold leading-none">{fmt(item.priceMinor)}</p>
              )}
              {item.budgetMinor !== undefined && (
                <p className="tabular mt-1 text-xs text-ink/60">Budget {fmt(item.budgetMinor)}</p>
              )}
            </div>
            {item.watched && <PriceSparkline itemId={item.id} />}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs font-medium">
          <span className={`rounded-full px-2 py-0.5 ${status.cls}`}>{status.text}</span>
          {item.dropPercent !== undefined && (
            <span className="tabular rounded-full bg-gold/20 px-2 py-0.5 text-[#92400E]">📉 −{item.dropPercent}%</span>
          )}
          {item.simulated && <span className="rounded-full border border-ink/30 px-2 py-0.5 text-ink/70">Simulated price drop</span>}
          {item.inStock === false && <span className="rounded-full bg-ink/10 px-2 py-0.5">Out of stock</span>}
          {item.inStock === true && item.watched && <span className="rounded-full bg-pine/15 px-2 py-0.5 text-pine">In stock</span>}
          {item.claimedByName && !item.claimedByMe && <span className="text-ink/60">by {item.claimedByName}</span>}
        </div>

        {canClaim && (
          <button
            type="button"
            onClick={() => void onClaim()}
            disabled={busy}
            className="mt-3 w-full rounded-full bg-ink px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-holly focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-holly disabled:opacity-60"
          >
            {busy ? "Claiming…" : "I'll get this"}
          </button>
        )}
        {note && (
          <p role="status" className="mt-2 text-xs text-ink/70">
            {note}
          </p>
        )}
      </article>
    </li>
  );
}
