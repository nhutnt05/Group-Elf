import type { ReactNode } from "react";

/** One line that says what to type in the chat to fill this space. */
export function EmptyState({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="rounded-3xl border border-dashed border-line bg-surface/60 px-5 py-8 text-center text-sub">
      <div aria-hidden className="mb-2 text-2xl">
        {icon}
      </div>
      <p className="mx-auto max-w-xs text-sm leading-relaxed">{children}</p>
    </div>
  );
}

/** The chat phrase, shown the way people type it. */
export function Say({ children }: { children: ReactNode }) {
  return <q className="font-medium text-ink [quotes:'“'_'”']">{children}</q>;
}
