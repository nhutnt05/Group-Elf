import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";

// A screen recording of the real app (Playwright + ffmpeg, waits sped up). MP4 first for
// Safari, WebM as the fallback; captions say what each step shows.
export const DEMO_MP4 = "/demo/groupelf-demo.mp4";
export const DEMO_WEBM = "/demo/groupelf-demo.webm";
export const DEMO_CAPTIONS = "/demo/groupelf-demo.vtt";
export const DEMO_POSTER = "/demo/groupelf-demo.jpg";

const STYLES = {
  hero: "inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-ink bg-cream px-6 text-[15px] font-bold text-ink shadow-[0_4px_0_#17130F] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[0_1px_0_#17130F]",
  header: "hidden min-h-10 items-center whitespace-nowrap sm:inline-flex gap-1.5 rounded-full px-3 text-sm font-semibold text-ink hover:bg-ink/5",
} as const;

function Player({ autoPlay, onMissing }: { autoPlay: boolean; onMissing: () => void }) {
  return (
    <video
      className="aspect-video w-full rounded-2xl bg-canvas"
      poster={DEMO_POSTER}
      controls
      playsInline
      muted
      autoPlay={autoPlay}
      preload={autoPlay ? "auto" : "metadata"}
    >
      <source src={DEMO_MP4} type="video/mp4" />
      {/* The last source failing means no format could play. */}
      <source src={DEMO_WEBM} type="video/webm" onError={onMissing} />
      <track kind="captions" src={DEMO_CAPTIONS} srcLang="en" label="English" default />
    </video>
  );
}

function Missing() {
  return (
    <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-2xl bg-canvas px-6 text-center">
      <p className="font-display text-lg font-bold">The video lands soon.</p>
      <p className="max-w-sm text-sm text-sub">Meanwhile, the chat on the home page runs the real thing.</p>
      <a href="/#try" className="text-sm font-medium underline underline-offset-4">
        Try it live
      </a>
    </div>
  );
}

/** The demo video inline on the landing page. */
export function DemoVideo() {
  const [missing, setMissing] = useState(false);
  return (
    <div className="rounded-[2rem] border-[3px] border-ink bg-surface p-2 shadow-[0_8px_0_#17130F]">
      {missing ? <Missing /> : <Player autoPlay={false} onMissing={() => setMissing(true)} />}
    </div>
  );
}

/** "▶ Demo video": the video in a dialog, on every page (docs/04 §1). */
export function WatchDemo({ variant = "header" }: { variant?: keyof typeof STYLES }) {
  const [missing, setMissing] = useState(false);
  return (
    <Dialog.Root onOpenChange={(open) => open && setMissing(false)}>
      <Dialog.Trigger className={`${STYLES[variant]} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink`}>
        <span aria-hidden className="text-xs">
          ▶
        </span>
        {variant === "hero" ? "Watch the demo" : "Demo video"}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm motion-safe:animate-in motion-safe:fade-in" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(94vw,1040px)] -translate-x-1/2 -translate-y-1/2 rounded-[1.75rem] border-[3px] border-ink bg-surface p-2 text-ink shadow-[0_8px_0_#17130F] focus:outline-none sm:p-3">
          <div className="mb-2 flex items-center justify-between gap-3 px-2 pt-1">
            <Dialog.Title className="font-display text-base font-bold">GroupElf on the live site</Dialog.Title>
            <Dialog.Close className="rounded-full px-3 py-1 text-sm text-sub hover:bg-canvas hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink">
              Close
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            A message is typed in the family chat, and the board updates live beside it.
          </Dialog.Description>
          {missing ? <Missing /> : <Player autoPlay onMissing={() => setMissing(true)} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
