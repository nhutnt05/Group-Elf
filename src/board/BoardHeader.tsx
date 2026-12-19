import { initials } from "@/lib/format";
import type { Id } from "../../convex/_generated/dataModel";
import { useBoard } from "./context";
import { MemberPicker } from "./MemberPicker";
import { SnowToggle } from "./Snow";
import { SyncedDot } from "./SyncedDot";

const AVATAR_TINTS = ["bg-holly", "bg-pine", "bg-gold text-night", "bg-cream text-night", "bg-night-700"];

export function BoardHeader({
  name,
  paused,
  snow,
  onPick,
}: {
  name: string;
  paused: boolean;
  snow: { on: boolean; toggle: () => void; reduced: boolean };
  onPick: (id: Id<"members"> | null) => void;
}) {
  const { members } = useBoard();
  return (
    <header className="px-4 pb-4 pt-5 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <a href="/" className="text-sm font-semibold text-frost hover:text-cream">
          GroupElf
        </a>
        <div className="flex items-center gap-2">
          <SyncedDot />
          <SnowToggle {...snow} />
        </div>
      </div>
      <h1 className="mt-4 text-[2rem] font-extrabold leading-[1.1] tracking-tight text-cream sm:text-5xl">{name}</h1>
      {paused && (
        <p className="mt-2 text-sm text-gold">GroupElf is paused in this chat. Say “@elf start” to wake it.</p>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <ul className="flex -space-x-2" aria-label="Members">
          {members.slice(0, 8).map((m, i) => (
            <li
              key={m.id}
              title={m.displayName}
              className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-cream ring-2 ring-night ${AVATAR_TINTS[i % AVATAR_TINTS.length]}`}
            >
              <span aria-hidden>{initials(m.displayName)}</span>
              <span className="sr-only">{m.displayName}</span>
            </li>
          ))}
          {members.length > 8 && (
            <li className="flex h-9 w-9 items-center justify-center rounded-full bg-night-800 text-xs text-frost ring-2 ring-night">
              +{members.length - 8}
            </li>
          )}
        </ul>
        <MemberPicker onPick={onPick} />
      </div>
    </header>
  );
}
