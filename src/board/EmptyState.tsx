import type { ReactNode } from "react";

/** One line that says what to type in the chat to fill this space. */
export function EmptyState({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-night-700 px-5 py-8 text-center text-frost">
      <div aria-hidden className="mb-2 text-2xl">
        {icon}
      </div>
      <p className="mx-auto max-w-xs text-sm leading-relaxed">{children}</p>
    </div>
  );
}

/** The chat phrase, shown the way people type it. */
export function Say({ children }: { children: ReactNode }) {
  return <q className="font-medium text-cream [quotes:'“'_'”']">{children}</q>;
}
