type Stats = { giftsClaimed: number; giftsBought: number; settledTransfers: number; events: number };

/**
 * "Family Wrapped" (docs/03 §9c): Treg's picture has no text on purpose. The
 * numbers are counted by code and drawn here as HTML, so they're always right.
 */
export function WrappedCard({ card }: { card: { imageUrl: string | null; stats: Stats } }) {
  const { stats } = card;
  const lines: Array<[number, string, string]> = [
    [stats.giftsClaimed, "gift claimed", "gifts claimed"],
    [stats.giftsBought, "gift bought", "gifts bought"],
    [stats.settledTransfers, "transfer settles every cost", "transfers settle every cost"],
    [stats.events, "plan made", "plans made"],
  ];
  return (
    <figure className="relative aspect-[4/5] w-full max-w-xs overflow-hidden rounded-2xl bg-night-800 shadow-[0_16px_32px_-16px_rgb(0_0_0/0.8)]">
      {card.imageUrl && <img src={card.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      <div className="absolute inset-0 bg-gradient-to-b from-night/85 via-night/40 to-transparent" />
      <figcaption className="relative p-5 text-cream">
        <p className="text-sm font-semibold text-gold">Family Wrapped</p>
        <ul className="mt-3 space-y-1.5">
          {lines.map(([n, one, many]) => (
            <li key={many} className="flex items-baseline gap-2">
              <span className="tabular text-3xl font-extrabold leading-none">{n}</span>
              <span className="text-sm">{n === 1 ? one : many}</span>
            </li>
          ))}
        </ul>
      </figcaption>
      <p className="absolute bottom-2 right-3 text-[10px] text-cream/70">Picture: AI (Treg) · numbers: GroupElf</p>
    </figure>
  );
}
