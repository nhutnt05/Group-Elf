import { useEffect } from "react";
import { DemoVideo, WatchDemo } from "@/components/WatchDemo";
import { BoardPage } from "@/pages/BoardPage";
import { TryChat } from "@/try/TryChat";

const STEPS = [
  { icon: "🧝", title: "Add the elf", text: "Add the GroupElf line to your family's iMessage group." },
  { icon: "👋", title: "Say hello", text: "It answers with a privacy note and the link to your board." },
  { icon: "💬", title: "Talk as usual", text: "Mention @elf for wishes, shared costs and plans, or just send a voice note." },
];

const PRIVACY = [
  "Phone numbers are never stored. Members are kept as a one-way code and a display name.",
  "Say “@elf stop” to pause it, “@elf forget me” to erase what it knows about you.",
  "No price alerts at night: proactive messages wait for the morning.",
  "The board hides claims on your own wishes, so gifts stay a surprise.",
];

// Measured, not estimated: docs/validation.md.
const NUMBERS = [
  { value: "0¢", label: "lost settling up 10,000 random families", tint: "bg-[#DDF3E4]" },
  { value: "38/38", label: "test messages turned into the right action", tint: "bg-[#FFF0C2]" },
  { value: "2.8 s", label: "median reply to a text message", tint: "bg-[#FFE1E7]" },
];

const RIBBON = ["Voice notes", "Real prices", "Secret Santa", "Settle-up to the cent", "Price-drop alerts", "No app to install"];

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

// Emoji stickers around the hero: decoration only, hidden from screen readers.
const STICKERS = [
  { e: "🎁", cls: "left-[5%] top-[12%] -rotate-12 text-6xl" },
  { e: "🧣", cls: "right-[6%] top-[10%] rotate-12 text-6xl" },
  { e: "🎄", cls: "left-[8%] top-[58%] rotate-6 text-5xl" },
  { e: "🧾", cls: "right-[9%] top-[56%] -rotate-6 text-5xl" },
  { e: "🦌", cls: "left-[30%] bottom-[6%] -rotate-3 text-5xl" },
  { e: "🎅", cls: "right-[30%] bottom-[5%] rotate-6 text-5xl" },
];

const btn =
  "inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-ink px-6 text-[15px] font-bold shadow-[0_4px_0_#17130F] transition-transform hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[0_1px_0_#17130F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink";

export function Landing() {
  useEffect(() => {
    document.title = "GroupElf: your family chat, organized by an elf";
  }, []);
  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b-2 border-ink bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
          <a href="/" className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-tight">
            <span aria-hidden className="sticker-sm -rotate-6 text-2xl">
              🧝
            </span>
            GroupElf
          </a>
          <nav className="flex items-center gap-1 text-sm font-semibold sm:gap-2">
            <a href="#how" className="hidden rounded-full px-3 py-2 hover:bg-ink/5 md:inline">
              How it works
            </a>
            <a href="/g/demo" className="hidden rounded-full px-3 py-2 hover:bg-ink/5 sm:inline">
              Demo board
            </a>
            <WatchDemo />
            <a href="#try" className={`${btn} min-h-10 whitespace-nowrap bg-gold px-4 text-sm`}>
              Try it live
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-3 pt-6 sm:px-5 sm:pt-10">
          <div className="dots relative overflow-hidden rounded-[2.5rem] border-[3px] border-ink bg-spruce px-6 pb-28 pt-12 text-center text-cream shadow-[0_8px_0_#17130F] sm:px-10 sm:pb-36 sm:pt-16">
            {STICKERS.map((s) => (
              <span key={s.e} aria-hidden className={`sticker absolute hidden md:flex ${s.cls}`}>
                {s.e}
              </span>
            ))}
            <p className="inline-flex items-center gap-2 rounded-full border border-cream/30 px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-cream/90">
              <span aria-hidden className="h-2 w-2 rounded-full bg-[#4ADE80]" />
              Lives in iMessage
            </p>
            <h1 className="relative mx-auto mt-6 max-w-4xl font-display text-[3.25rem] font-extrabold leading-[0.95] tracking-[-0.04em] sm:text-[6.5rem]">
              Your family chat,
              <span className="block text-gold">organized by an elf.</span>
            </h1>
            <p className="relative mx-auto mt-7 max-w-xl text-lg leading-relaxed text-cream/85">
              Wishlists, shared costs, Secret Santa and plans. Say it once in the chat and it lands on{" "}
              <strong className="text-cream">one live board</strong> for the whole family. No app to install.
            </p>
            <div className="relative mt-9 flex flex-wrap items-center justify-center gap-3">
              <a href="#try" className={`${btn} bg-gold text-ink`}>
                Try it live
                <span aria-hidden>↓</span>
              </a>
              <WatchDemo variant="hero" />
            </div>
          </div>
        </section>

        <div aria-hidden className="relative z-10 -mt-6 -rotate-[1.5deg] border-y-2 border-ink bg-holly py-3 text-cream sm:-mt-9">
          <div className="marquee flex w-max gap-8 font-display text-lg font-extrabold uppercase tracking-wide">
            {[0, 1].map((k) => (
              <div key={k} className="flex shrink-0 gap-8">
                {RIBBON.map((r) => (
                  <span key={r} className="flex items-center gap-8">
                    {r}
                    <span className="text-gold">✦</span>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        <section aria-label="Measured results" className="mx-auto mt-16 max-w-6xl px-5">
          <dl className="grid gap-4 sm:grid-cols-3">
            {NUMBERS.map((n, i) => (
              <div
                key={n.label}
                className={`rounded-3xl border-2 border-ink p-6 shadow-[0_4px_0_#17130F] ${n.tint} ${["-rotate-1", "rotate-1", "-rotate-[0.5deg]"][i]}`}
              >
                <dt className="sr-only">{n.label}</dt>
                <dd className="tabular font-display text-5xl font-extrabold tracking-[-0.03em]">{n.value}</dd>
                <dd className="mt-2 font-medium leading-snug text-ink/75">{n.label}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-center text-sm text-sub">
            Every number is from a run anyone can repeat.{" "}
            <a href="https://github.com/nhutnt05/Group-Elf/blob/main/docs/validation.md" className="font-semibold text-ink underline underline-offset-4">
              How we measured
            </a>
          </p>
        </section>

        {/* The product itself: a real chat next to the real board. */}
        <section id="try" aria-labelledby="h-try" className="mx-auto mt-24 max-w-6xl scroll-mt-20 px-3 sm:px-5">
          <div className="text-center">
            <p className="text-sm font-bold uppercase tracking-[0.14em] text-holly">Live demo</p>
            <h2 id="h-try" className="mt-2 font-display text-5xl font-extrabold tracking-[-0.035em] sm:text-6xl">
              Talk to the elf.
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-lg text-sub">
              A pretend family chat running the real GroupElf. Type, or hold the mic, and watch the board change. This is the
              real service, not a recording.
            </p>
          </div>
          <div className="mt-10 rounded-[2rem] border-[3px] border-ink bg-[#FFEBC7] p-2 shadow-[0_8px_0_#17130F] sm:p-3">
            <div className="grid items-stretch gap-2 sm:gap-3 lg:grid-cols-[minmax(0,420px)_1fr]">
              <TryChat />
              <div className="h-[620px] overflow-y-auto rounded-3xl border-2 border-ink bg-canvas">
                <BoardPage shareToken="demo" embedded />
              </div>
            </div>
          </div>
          <p className="mt-5 text-center text-sm text-sub">
            <a href="/g/demo" className="font-semibold text-ink underline underline-offset-4">
              Open the full demo board
            </a>{" "}
            · it resets every hour
          </p>
        </section>

        <section aria-labelledby="h-video" className="mx-auto mt-28 max-w-6xl px-5">
          <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.6fr]">
            <div>
              <p className="text-sm font-bold uppercase tracking-[0.14em] text-holly">Demo video</p>
              <h2 id="h-video" className="mt-2 font-display text-5xl font-extrabold leading-[0.95] tracking-[-0.035em]">
                One family,
                <span className="block text-spruce">one minute.</span>
              </h2>
              <p className="mt-4 max-w-sm leading-relaxed text-sub">
                A wish, a voice note, a shared bill and the settle-up, recorded on the real app. Waits are sped up; nothing
                is staged.
              </p>
            </div>
            <DemoVideo />
          </div>
        </section>

        <section id="how" aria-labelledby="h-how" className="mx-auto mt-28 max-w-6xl scroll-mt-20 px-5">
          <h2 id="h-how" className="text-center font-display text-5xl font-extrabold tracking-[-0.035em]">
            Three steps. <span className="text-holly">Then just talk.</span>
          </h2>
          <ol className="mt-12 grid gap-5 sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative rounded-3xl border-2 border-ink bg-surface p-6 pt-10 shadow-[0_4px_0_#17130F]">
                <span aria-hidden className="sticker absolute -top-7 left-6 text-4xl">
                  {s.icon}
                </span>
                <span className="tabular text-sm font-bold text-sub">Step {i + 1}</span>
                <h3 className="mt-1 font-display text-2xl font-extrabold tracking-tight">{s.title}</h3>
                <p className="mt-2 leading-relaxed text-sub">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="h-privacy" className="mx-auto mt-28 max-w-6xl px-3 sm:px-5">
          <div className="dots grid gap-10 rounded-[2.5rem] border-[3px] border-ink bg-spruce p-8 text-cream shadow-[0_8px_0_#17130F] sm:p-12 lg:grid-cols-[1fr_1.3fr]">
            <h2 id="h-privacy" className="font-display text-5xl font-extrabold leading-[0.95] tracking-[-0.035em]">
              A family chat is private.
              <span className="block text-gold">GroupElf acts like it.</span>
            </h2>
            <ul className="space-y-4">
              {PRIVACY.map((p) => (
                <li key={p} className="flex gap-3 leading-relaxed text-cream/85">
                  <span aria-hidden className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold text-xs font-bold text-ink">
                    ✓
                  </span>
                  {p}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="h-built" className="mx-auto mt-24 max-w-6xl px-5 pb-24">
          <h2 id="h-built" className="text-center text-sm font-bold uppercase tracking-[0.14em] text-sub">
            Built with
          </h2>
          <ul className="mt-6 flex flex-wrap justify-center gap-3">
            {PARTNERS.map((p) => (
              <li key={p.name} title={p.use} className="rounded-full border-2 border-ink bg-surface px-4 py-2 text-center">
                <span className="font-display text-lg font-extrabold tracking-tight">{p.name}</span>
                <span className="ml-2 text-sm text-sub">{p.use}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="border-t-2 border-ink bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm font-medium">
          <span>🧝 GroupElf · made for Build Break</span>
          <a href="https://github.com/nhutnt05/Group-Elf" className="underline underline-offset-4">
            Source on GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
