import type { Id } from "../../convex/_generated/dataModel";
import { useBoard } from "./context";
import { EmptyState, Say } from "./EmptyState";
import { type BoardItem, ItemCard } from "./ItemCard";

export function WishlistColumn({
  member,
  items,
  fresh,
  fluid = false,
}: {
  member: { id: Id<"members">; displayName: string };
  items: BoardItem[];
  fresh: Set<string>;
  /** In a grid (the board next to the Try-it-now chat): fill the cell. */
  fluid?: boolean;
}) {
  const { me } = useBoard();
  const mine = me === member.id;
  return (
    <section aria-labelledby={`col-${member.id}`} className={fluid ? "min-w-0" : "w-full shrink-0 snap-start sm:w-72"}>
      <h2 id={`col-${member.id}`} className="flex items-baseline justify-between gap-2 border-b border-line pb-2 font-display text-xl font-semibold tracking-tight text-ink">
        <span>{mine ? `${member.displayName} (you)` : member.displayName}</span>
        <span className="tabular text-sm font-normal text-sub">
          {items.length} {items.length === 1 ? "wish" : "wishes"}
        </span>
      </h2>
      {mine && items.length > 0 && (
        <p className="mt-2 text-xs text-sub">Claims on your own wishes stay hidden from you.</p>
      )}
      {items.length === 0 ? (
        <div className="mt-4">
          <EmptyState icon="🎁">
            Say <Say>@elf {member.displayName} wants…</Say> in your chat.
          </EmptyState>
        </div>
      ) : (
        <ul className="mt-1 space-y-1">
          {items.map((item) => (
            <ItemCard key={item.id} item={item} recipientId={member.id} isNew={fresh.has(item.id)} />
          ))}
        </ul>
      )}
    </section>
  );
}
