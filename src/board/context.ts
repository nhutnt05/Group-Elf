import { createContext, useContext, useEffect, useRef } from "react";
import type { Id } from "../../convex/_generated/dataModel";

export type BoardCtx = {
  shareToken: string;
  currency: string;
  locale: "en" | "vi";
  timezone: string;
  me: Id<"members"> | null;
  members: Array<{ id: Id<"members">; displayName: string }>;
};

export const Board = createContext<BoardCtx | null>(null);

export function useBoard(): BoardCtx {
  const ctx = useContext(Board);
  if (!ctx) throw new Error("useBoard outside <Board.Provider>");
  return ctx;
}

/**
 * Ids that arrived after the first render: those rows animate in (the demo
 * moment — a phone sends, the board moves). The first load never animates.
 */
export function useNewIds(ids: readonly string[] | undefined): Set<string> {
  const seen = useRef<Set<string> | null>(null);
  const fresh = new Set<string>();
  if (ids && seen.current) for (const id of ids) if (!seen.current.has(id)) fresh.add(id);
  useEffect(() => {
    if (!ids) return;
    seen.current ??= new Set();
    for (const id of ids) seen.current.add(id);
  }, [ids]);
  return fresh;
}
