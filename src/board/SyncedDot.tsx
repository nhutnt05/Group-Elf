import { useConvexConnectionState } from "convex/react";

/** Green while the live connection is up: board changes arrive without a reload. */
export function SyncedDot() {
  const { isWebSocketConnected, hasEverConnected } = useConvexConnectionState();
  const live = isWebSocketConnected;
  const label = live ? "Live" : hasEverConnected ? "Reconnecting…" : "Connecting…";
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-frost" role="status" aria-live="polite">
      <span className="relative flex h-2 w-2">
        {live && <span className="absolute inline-flex h-full w-full rounded-full bg-pine opacity-60 motion-safe:animate-ping" />}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${live ? "bg-pine" : "bg-gold"}`} />
      </span>
      {label}
    </span>
  );
}
