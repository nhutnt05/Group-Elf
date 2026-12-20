import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";

// Day 5 adds the files; until then the dialog says so instead of a broken player.
export const DEMO_VIDEO = "/demo/groupelf-27s.mp4";
export const DEMO_CAPTIONS = "/demo/groupelf-27s.vtt";
export const DEMO_POSTER = "/demo/groupelf-27s.jpg";

const STYLES = {
  hero: "inline-flex min-h-12 items-center gap-2 rounded-full bg-holly px-6 text-base font-semibold text-cream hover:bg-holly/90",
  header: "inline-flex min-h-9 items-center gap-1.5 rounded-full border border-night-700 px-3.5 text-sm font-medium text-cream hover:border-frost",
} as const;

/** "▶ Watch the 27 s demo": the video in a dialog, on every page (docs/04 §1). */
export function WatchDemo({ variant = "header" }: { variant?: keyof typeof STYLES }) {
  const [missing, setMissing] = useState(false);
  return (
    <Dialog.Root onOpenChange={(open) => open && setMissing(false)}>
      <Dialog.Trigger
        className={`${STYLES[variant]} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold`}
      >
        <span aria-hidden>▶</span>
        {variant === "hero" ? "Watch the 27 s demo" : "Watch demo"}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-night/90 motion-safe:animate-in motion-safe:fade-in" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,960px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-night-800 p-3 text-cream shadow-2xl focus:outline-none sm:p-4">
          <div className="mb-2 flex items-center justify-between gap-3 px-1">
            <Dialog.Title className="text-sm font-semibold">GroupElf in 27 seconds</Dialog.Title>
            <Dialog.Close className="rounded-full px-3 py-1 text-sm text-frost hover:text-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">
              Close
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            A phone sends a message in the family chat, and the board updates live beside it.
          </Dialog.Description>
          {missing ? (
            <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-xl bg-night px-6 text-center">
              <p className="text-lg font-semibold">The video lands soon.</p>
              <p className="max-w-sm text-sm text-frost">Meanwhile, the chat on the home page runs the real thing.</p>
              <Dialog.Close asChild>
                <a href="/#try" className="text-sm text-gold underline underline-offset-4">
                  Try it now
                </a>
              </Dialog.Close>
            </div>
          ) : (
            <video
              className="aspect-video w-full rounded-xl bg-night"
              src={DEMO_VIDEO}
              poster={DEMO_POSTER}
              controls
              autoPlay
              muted
              playsInline
              onError={() => setMissing(true)}
            >
              <track kind="captions" src={DEMO_CAPTIONS} srcLang="en" label="English" default />
            </video>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
