import { useQuery } from "convex/react";
import { useEffect } from "react";
import { api } from "../../convex/_generated/api";
import { SnowLayer } from "@/board/Snow";
import { useSnow } from "@/board/useSnow";
import { WatchDemo } from "@/components/WatchDemo";

/** One person's Secret Santa reveal (docs/04 §1). Only the token holder can open it. */
export function SantaPage({ revealToken }: { revealToken: string }) {
  const r = useQuery(api.santa.reveal, { revealToken });
  const snow = useSnow(true);
  useEffect(() => {
    document.title = "Your Secret Santa · GroupElf";
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-6 text-center text-ink">
      {snow.on && r && <SnowLayer />}
      <div className="absolute right-4 top-4">
        <WatchDemo />
      </div>
      {r === undefined ? (
        <p className="text-sub" aria-busy="true">
          Opening your envelope…
        </p>
      ) : r === null ? (
        <div className="max-w-sm">
          <h1 className="text-2xl font-bold">This reveal link doesn't work</h1>
          <p className="mt-2 text-sub">The draw may have been cancelled. Ask GroupElf in your chat to send your link again.</p>
        </div>
      ) : (
        <div className="max-w-md">
          <p className="text-sub">{r.groupName} Secret Santa</p>
          <h1 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-[-0.03em] sm:text-5xl">
            You're Secret Santa for
            <span className="mt-2 block text-5xl text-holly sm:text-6xl">{r.receiver} 🎁</span>
          </h1>
          {r.budget && <p className="tabular mt-6 text-lg">Budget {r.budget}</p>}
          <p className="mt-8 text-sm text-sub">Keep it to yourself. Nobody else can open this page.</p>
          <button
            type="button"
            onClick={snow.toggle}
            disabled={snow.reduced}
            className="mt-4 text-xs text-sub underline underline-offset-4 disabled:hidden"
          >
            {snow.on ? "Stop the snow" : "Let it snow"}
          </button>
        </div>
      )}
    </div>
  );
}
