import { useEffect } from "react";
import { DemoVideo, WatchDemo } from "@/components/WatchDemo";
import { BoardPage } from "@/pages/BoardPage";
import { TryChat } from "@/try/TryChat";

const STEPS = [
  { title: "Add the elf", text: "Add the GroupElf line to your family's iMessage group." },
  { title: "Say hello", text: "It answers with a privacy note and the link to your board." },
  { title: "Talk as usual", text: "Mention @elf for wishes, shared costs and plans, or just send a voice note." },
];

const PRIVACY = [
  "Phone numbers are never stored. Members are kept as a one-way code and a display name.",
  "Say “@elf stop” to pause it, “@elf forget me” to erase what it knows about you.",
  "No price alerts at night: proactive messages wait for the morning.",
  "The board hides claims on your own wishes, so gifts stay a surprise.",
];

// Measured, not estimated: docs/validation.md.
const NUMBERS = [
  { value: "0¢", label: "lost settling up 10,000 random families" },
  { value: "38/38", label: "test messages turned into the right action" },
  { value: "2.8 s", label: "median reply to a text message" },
];

const PARTNERS = [
  { name: "Convex", use: "database, live board, jobs" },
  { name: "Photon", use: "iMessage in and out" },
  { name: "Mastra", use: "the agent and its tools" },
  { name: "AssemblyAI", use: "voice notes to text" },
  { name: "Firecrawl", use: "real prices from links" },
  { name: "Anchor Browser", use: "prices from stubborn shops" },
  { name: "Treg", use: "the Family Wrapped picture" },
  { name: "Sentry", use: "error alerts, ids only" },
];

const pill =
  "inline-flex min-h-12 items-center gap-2 rounded-full px-6 text-[15px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";

export function Landing() {
  useEffect(() => {
    document.title = "GroupElf: your family chat, organized by an elf";
  }, []);
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-transparent bg-canvas/80 backdrop-blur supports-[backdrop-filter]:bg-canvas/70">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
          <a href="/" className="flex items-center gap-2 font-display text-lg font-bold tracking-tight">
            <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface text-base">
              🧝
            </span>
            GroupElf
          </a>
          <nav className="flex items-center gap-1 text-sm sm:gap-2">
            <a href="#how" className="hidden rounded-full px-3 py-2 text-sub hover:text-ink md:inline">
              How it works
            </a>
            <a href="/g/demo" className="hidden rounded-full px-3 py-2 text-sub hover:text-ink sm:inline">
              Demo board
            </a>
            <WatchDemo />
            <a href="#try" className={`${pill} min-h-10 bg-ink px-4 text-sm text-white hover:bg-ink/85`}>
              Try it live
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-5 pb-10 pt-14 sm:pt-24">
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-sm text-sub">
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-pine" />
            Works in the iMessage group you already have
          </p>
          <h1 className="mt-6 max-w-4xl font-display text-[2.75rem] font-bold leading-[1.02] tracking-[-0.025em] sm:text-7xl">
            Your family chat,
            <span className="block text-sub">organized by an elf.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-sub">
            Wishlists, shared costs, Secret Santa and plans: say it once in the chat and it lands on one live board for
            everyone. No app to install.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a href="#try" className={`${pill} bg-ink text-white hover:bg-ink/85 focus-visible:outline-ink`}>
              Try it live
              <span aria-hidden className="rounded-full bg-white/15 px-2 py-0.5 text-xs font-medium">
                no iPhone needed
              </span>
            </a>
            <WatchDemo variant="hero" />
          </div>
          <dl className="mt-12 grid max-w-3xl gap-6 border-t border-line pt-6 sm:grid-cols-3">
            {NUMBERS.map((n) => (
              <div key={n.label}>
                <dt className="sr-only">{n.label}</dt>
                <dd className="tabular font-display text-3xl font-bold tracking-tight">{n.value}</dd>
                <dd className="mt-1 text-sm leading-snug text-sub">{n.label}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* The product itself, front and centre: a real chat next to the real board. */}
        <section id="try" aria-labelledby="h-try" className="mx-auto max-w-6xl scroll-mt-20 px-3 sm:px-5">
          <div className="rounded-[2rem] border border-line bg-[#EEF0F3] p-2 shadow-[0_1px_0_rgb(255_255_255)_inset] sm:p-3">
            <div className="flex flex-wrap items-center justify-between gap-3 px-3 pb-3 pt-2 sm:px-4">
              <div>
                <h2 id="h-try" className="font-display text-xl font-bold tracking-tight">
                  Try it live
                </h2>
                <p className="text-sm text-sub">
                  A pretend family chat running the real GroupElf. Type, or hold the mic, and watch the board change.
                </p>
              </div>
              <a href="/g/demo" className="rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-medium hover:border-ink/30">
                Open the full board
              </a>
            </div>
            <div className="grid items-stretch gap-2 sm:gap-3 lg:grid-cols-[minmax(0,420px)_1fr]">
              <TryChat />
              <div className="h-[620px] overflow-y-auto rounded-3xl border border-line bg-canvas">
                <BoardPage shareToken="demo" embedded />
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="h-video" className="mx-auto mt-28 max-w-6xl px-5">
          <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.6fr]">
            <div>
              <h2 id="h-video" className="font-display text-4xl font-bold leading-tight tracking-[-0.03em]">
                Forty seconds,
                <span className="block text-sub">one family.</span>
              </h2>
              <p className="mt-4 max-w-sm leading-relaxed text-sub">
                A wish, a real price, a shared bill and the settle-up, recorded on the live site. Nothing staged.
              </p>
            </div>
            <DemoVideo />
          </div>
        </section>

        <section id="how" aria-labelledby="h-how" className="mx-auto mt-28 max-w-6xl scroll-mt-20 px-5">
          <h2 id="h-how" className="font-display text-4xl font-bold tracking-[-0.03em]">
            Three steps.
            <span className="text-sub"> Then just talk.</span>
          </h2>
          <ol className="mt-10 grid gap-4 sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-3xl border border-line bg-surface p-6">
                <span className="tabular flex h-8 w-8 items-center justify-center rounded-full bg-ink text-sm font-bold text-white">
                  {i + 1}
                </span>
                <h3 className="mt-5 font-display text-xl font-bold tracking-tight">{s.title}</h3>
                <p className="mt-2 leading-relaxed text-sub">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="h-privacy" className="mx-auto mt-28 max-w-6xl px-5">
          <div className="grid gap-10 rounded-[2rem] bg-ink p-8 text-white sm:p-12 lg:grid-cols-[1fr_1.4fr]">
            <h2 id="h-privacy" className="font-display text-4xl font-bold leading-tight tracking-[-0.03em]">
              A family chat is private.
              <span className="block text-white/50">GroupElf acts like it.</span>
            </h2>
            <ul className="space-y-4">
              {PRIVACY.map((p) => (
                <li key={p} className="flex gap-3 leading-relaxed text-white/80">
                  <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs text-white">
                    ✓
                  </span>
                  {p}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="h-built" className="mx-auto mt-28 max-w-6xl px-5 pb-24">
          <h2 id="h-built" className="text-center text-sm text-sub">
            Built with
          </h2>
          <ul className="mt-6 flex flex-wrap justify-center gap-x-10 gap-y-6">
            {PARTNERS.map((p) => (
              <li key={p.name} className="group text-center" title={p.use}>
                <p className="font-display text-2xl font-bold tracking-tight text-ink/35 transition-colors group-hover:text-ink">{p.name}</p>
                <p className="mt-0.5 text-xs text-sub">{p.use}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-sub">
          <span>GroupElf · made for Build Break</span>
          <a href="https://github.com/nhutnt05/Group-Elf" className="hover:text-ink">
            Source on GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
