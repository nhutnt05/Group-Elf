import type { Id } from "../../convex/_generated/dataModel";
import { useBoard } from "./context";

/**
 * "I am…" — who is looking. Needed to claim a gift, and it hides the claims
 * on your own wishes (surprise protection). Kept in the URL (?me=) and in
 * localStorage per board.
 */
export function MemberPicker({ onPick }: { onPick: (id: Id<"members"> | null) => void }) {
  const { members, me } = useBoard();
  return (
    <label className="flex items-center gap-2 text-sm text-sub">
      <span>I am</span>
      <select
        value={me ?? ""}
        onChange={(e) => onPick((e.target.value || null) as Id<"members"> | null)}
        className="min-h-9 rounded-full border border-line bg-surface px-3 py-1 text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink"
      >
        <option value="">…choose your name</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.displayName}
          </option>
        ))}
      </select>
    </label>
  );
}
