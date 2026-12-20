import { type ReactNode, useEffect } from "react";
import { DemoVideo, WatchDemo } from "@/components/WatchDemo";
import { BoardPage } from "@/pages/BoardPage";
import { TryChat } from "@/try/TryChat";
import { tryExample } from "@/try/tryEvent";

// The iMessage line families add. Not in the repo: set VITE_ELF_LINE on the host when it is public.
const ELF_LINE = (import.meta.env.VITE_ELF_LINE as string | undefined)?.trim();

const STEPS = [
  {
    icon: "🧝",
    title: "Add the elf",
    text: ELF_LINE ? `Add ${ELF_LINE} to your family's iMessage group.` : "Add the GroupElf line to your family's iMessage group.",
  },
  { icon: "👋", title: "Say hello", text: "It answers with a privacy note and the link to your board." },
  { icon: "💬", title: "Talk as usual", text: "Mention @elf for wishes, shared costs and plans, or just send a voice note." },
];

// What the elf does, each with a line you can send it. Matches the agent's tools (convex/agent/toolSpecs.ts).
const FEATURES = [
  {
    icon: "🎁",
    tint: "bg-[#FFE4E9]",
    title: "Wishlists",
    text: "Everyone's wishes on one board. Paste a shop link and it checks the real price. Claims stay hidden from the person, so gifts stay a surprise.",
    say: "@elf Mom wants a red wool scarf, under $60",
  },
  {
    icon: "💸",
    tint: "bg-[#DCF2E3]",
    title: "Shared costs",
    text: "Say who paid and for what. It splits to the cent and works out the fewest payments to settle up.",
    say: "@elf I paid $84 for the turkey, split with everyone",
  },
  {
    icon: "🎙",
    tint: "bg-[#DCEBFF]",
    title: "Voice notes",
    text: "Too busy to type? Send a voice note. It is turned into text and handled like any other message.",
    say: null,
  },
  {
    icon: "🛍",
    tint: "bg-[#FFF0C9]",
    title: "Gift ideas",
    text: "Ask for ideas and get three real products with real shop prices, then add one to the list by its number.",
    say: "@elf gift ideas for Dad under $40",
  },
  {
    icon: "🎅",
    tint: "bg-[#FFE4E9]",
    title: "Secret Santa",
    text: "Draw names in one message, with a budget and couples kept apart. Each person sees only their own match.",
    say: "@elf secret santa, $30 budget",
  },
  {
    icon: "📅",
    tint: "bg-[#EDE6FF]",
    title: "Plans",
    text: "Dinners, trips and parties land on a shared timeline with the right date and time.",
    say: "@elf Christmas dinner Saturday 6pm at Grandma's",
  },
];

const PRIVACY = [
  "Phone numbers are never stored. Members are kept as a one-way code and a display name.",
  "Say “@elf stop” to pause it, “@elf forget me” to erase what it knows about you.",
  "No price alerts at night: proactive messages wait for the morning.",
  "The board hides claims on your own wishes, so gifts stay a surprise.",
];

// Measured, not estimated: docs/validation.md. Shown as hanging gift tags, like the cards on the board.
const NUMBERS = [
  { value: "0¢", label: "lost settling up 10,000 random families", tilt: "-rotate-2" },
  { value: "38/38", label: "test messages turned into the right action", tilt: "rotate-1" },
  { value: "2.8 s", label: "median reply to a text message", tilt: "-rotate-1" },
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

const primary =
  "inline-flex min-h-12 items-center gap-2 rounded-full bg-holly px-6 text-[15px] font-semibold text-white shadow-[0_8px_20px_-8px_rgb(225_29_72/0.6)] transition-colors hover:bg-[#BE123C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink";

// A tag hanging from its red string: the board's own card shape.
function HangingTag({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`relative origin-top pt-7 ${className}`}>
      <span aria-hidden className="absolute left-1/2 top-0 h-9 w-0.5 -translate-x-1/2 bg-holly" />
      <div className="drop-shadow-[0_10px_18px_rgb(23_19_15/0.12)]">
        <div className="gift-tag bg-surface px-6 pb-6 pt-9">{children}</div>
      </div>
    </div>
  );
}

// The hero picture is the product's own story: a chat line becomes a tag on the board.
function HeroScene() {
  return (
    <div aria-hidden className="relative mx-auto w-full max-w-md select-none">
      <div className="rounded-[2rem] border border-line bg-surface p-5 shadow-[0_30px_60px_-30px_rgb(23_19_15/0.35)]">
        <p className="text-center text-xs font-medium text-sub">Carter Family 🎄 · iMessage</p>
        <div className="mt-4 space-y-3 text-[15px] leading-snug">
          <div className="pop" style={{ animationDelay: "0.3s" }}>
            <p className="mb-1 ml-3 text-xs text-sub">Mom</p>
            <p className="w-fit max-w-[85%] rounded-[1.25rem] rounded-bl-md bg-[#E9E9EB] px-4 py-2">
              @elf Leo wants a Lego space shuttle, under $50
            </p>
          </div>
          <div className="pop" style={{ animationDelay: "1.1s" }}>
            <p className="mb-1 ml-3 text-xs text-sub">🧝 GroupElf</p>
            <p className="w-fit max-w-[85%] rounded-[1.25rem] rounded-bl-md bg-[#E9E9EB] px-4 py-2">
              Added to Leo&apos;s wishlist with a budget of $50.
            </p>
          </div>
          <p className="pop ml-auto w-fit max-w-[85%] rounded-[1.25rem] rounded-br-md bg-imsg px-4 py-2 text-white" style={{ animationDelay: "2.6s" }}>
            🎙 I paid $84 for the turkey. Split it with everyone.
          </p>
        </div>
      </div>
      <HangingTag className="tag-drop -mt-2 ml-auto mr-4 w-56 rotate-3">
        <p className="text-xs font-medium text-sub">Leo&apos;s list</p>
        <p className="mt-1 font-display text-xl font-semibold">Lego space shuttle</p>
        <p className="mt-1 text-sm text-sub">Budget $50.00</p>
        <span className="mt-3 inline-block rounded-full bg-canvas px-2.5 py-0.5 text-xs font-medium text-sub ring-1 ring-line">
          Open
        </span>
      </HangingTag>
    </div>
  );
}

export function Landing() {
  useEffect(() => {
    document.title = "GroupElf: your family chat, organized by an elf";
  }, []);
  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
          <a href="/" className="flex items-center gap-2 font-display text-2xl font-semibold">
            <span aria-hidden>🧝</span>
            GroupElf
          </a>
          <nav className="flex items-center gap-1 text-sm font-medium sm:gap-2">
            <a href="#features" className="hidden rounded-full px-3 py-2 hover:bg-ink/5 md:inline">
              What it does
            </a>
            <a href="#how" className="hidden rounded-full px-3 py-2 hover:bg-ink/5 md:inline">
              Get started
            </a>
            {/* On phones the hero's "Watch the demo" button is enough. */}
            <span className="hidden sm:contents">
              <WatchDemo />
            </span>
            <a href="#try" className={`${primary} min-h-10 whitespace-nowrap px-4 text-sm`}>
              Try it live
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-10 pt-14 sm:pt-20 lg:grid-cols-[1.15fr_1fr]">
          <div>
            <h1 className="font-display text-5xl font-semibold leading-[1.02] tracking-[-0.015em] sm:text-[4.1rem]">
              Your family chat, organized by an elf.
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-sub">
              Wishlists, shared costs, Secret Santa and plans. Say it once in your iMessage group and it lands on one live
              board for the whole family. No app to install.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a href="#try" className={primary}>
                Try it live
                <span aria-hidden>↓</span>
              </a>
              <WatchDemo variant="hero" />
            </div>
            <p className="mt-5 text-sm text-sub">No signup to try. It speaks English and Vietnamese.</p>
          </div>
          <HeroScene />
        </section>

        <section aria-label="Measured results" className="mx-auto mt-12 max-w-5xl px-5">
          <dl className="grid gap-8 sm:grid-cols-3">
            {NUMBERS.map((n) => (
              <HangingTag key={n.label} className={n.tilt}>
                <dt className="sr-only">{n.label}</dt>
                <dd className="tabular text-center font-display text-5xl font-semibold">{n.value}</dd>
                <dd className="mt-2 text-center leading-snug text-sub">{n.label}</dd>
              </HangingTag>
            ))}
          </dl>
          <p className="mt-6 text-center text-sm text-sub">
            Every number is from a run anyone can repeat.{" "}
            <a href="https://github.com/nhutnt05/Group-Elf/blob/main/docs/validation.md" className="font-medium text-ink underline underline-offset-4">
              How we measured
            </a>
          </p>
        </section>

        <section id="features" aria-labelledby="h-features" className="mx-auto mt-28 max-w-6xl scroll-mt-20 px-5">
          <h2 id="h-features" className="font-display text-4xl font-semibold sm:text-5xl">
            One elf, six chores off your plate.
          </h2>
          <p className="mt-3 max-w-2xl text-lg text-sub">
            Mention @elf in the family chat and say it the way you would to a person. Tap an example to put it in the live
            chat below.
          </p>
          <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex flex-col rounded-[1.75rem] border border-line bg-surface p-6">
                <span aria-hidden className={`flex h-12 w-12 items-center justify-center rounded-2xl text-2xl ${f.tint}`}>
                  {f.icon}
                </span>
                <h3 className="mt-4 font-display text-2xl font-semibold">{f.title}</h3>
                <p className="mt-2 flex-1 leading-relaxed text-sub">{f.text}</p>
                {f.say ? (
                  <button
                    type="button"
                    onClick={() => tryExample(f.say ?? "")}
                    className="group mt-5 w-fit max-w-full rounded-[1.25rem] rounded-br-md bg-imsg px-4 py-2 text-left text-[15px] leading-snug text-white transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
                  >
                    {f.say}
                    <span className="sr-only"> (put this in the live chat)</span>
                  </button>
                ) : (
                  <a
                    href="#try"
                    className="mt-5 w-fit rounded-[1.25rem] rounded-br-md bg-imsg px-4 py-2 text-[15px] text-white transition-transform hover:-translate-y-0.5"
                  >
                    🎙 Hold the mic in the live chat
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>

        {/* The product itself: a real chat next to the real board. */}
        <section id="try" aria-labelledby="h-try" className="mx-auto mt-28 max-w-6xl scroll-mt-20 px-3 sm:px-5">
          <div className="px-2 sm:px-0">
            <h2 id="h-try" className="font-display text-4xl font-semibold sm:text-5xl">
              Try it: you&apos;re Emma in the Carter family chat.
            </h2>
            <p className="mt-3 max-w-2xl text-lg text-sub">
              This is the real GroupElf, not a recording. Type, or hold the mic, and watch the board on the right change.
            </p>
          </div>
          <div className="mt-8 rounded-[1.75rem] border border-line bg-surface p-2 shadow-[0_30px_60px_-35px_rgb(23_19_15/0.35)] sm:p-3">
            <div className="grid items-stretch gap-2 sm:gap-3 lg:grid-cols-[minmax(0,420px)_1fr]">
              <TryChat />
              <div className="h-[620px] overflow-y-auto rounded-3xl border border-line bg-canvas">
                <BoardPage shareToken="demo" embedded />
              </div>
            </div>
          </div>
          <p className="mt-5 text-center text-sm text-sub">
            <a href="/g/demo" className="inline-flex min-h-10 items-center font-medium text-ink underline underline-offset-4">
              Open the full demo board
            </a>
            . It resets every hour.
          </p>
        </section>

        <section aria-labelledby="h-video" className="mx-auto mt-28 max-w-6xl px-5">
          <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.6fr]">
            <div>
              <h2 id="h-video" className="font-display text-4xl font-semibold sm:text-5xl">
                One family, one minute.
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
          <h2 id="h-how" className="font-display text-4xl font-semibold sm:text-5xl">
            Three steps, then just talk.
          </h2>
          <ol className="mt-10 grid gap-8 sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="border-t-2 border-ink pt-5">
                <span className="tabular flex h-9 w-9 items-center justify-center rounded-full bg-holly font-display text-lg font-semibold text-white">
                  {i + 1}
                </span>
                <h3 className="mt-4 font-display text-2xl font-semibold">
                  {s.title} <span aria-hidden>{s.icon}</span>
                </h3>
                <p className="mt-2 leading-relaxed text-sub">{s.text}</p>
              </li>
            ))}
          </ol>
          {!ELF_LINE && (
            <p className="mt-8 rounded-2xl bg-[#FFF4D6] px-5 py-4 text-[#7C4A03]">
              GroupElf is in early access on iMessage. The live chat above runs the same elf and the same board, so you can
              try everything today.
            </p>
          )}
        </section>

        <section aria-labelledby="h-privacy" className="mx-auto mt-28 max-w-6xl px-3 sm:px-5">
          <div className="grid gap-10 rounded-[2rem] bg-[#E6F2EA] p-8 sm:p-12 lg:grid-cols-[1fr_1.3fr]">
            <h2 id="h-privacy" className="font-display text-4xl font-semibold leading-tight text-spruce sm:text-5xl">
              A family chat is private. GroupElf acts like it.
            </h2>
            <ul className="space-y-4">
              {PRIVACY.map((p) => (
                <li key={p} className="flex gap-3 leading-relaxed text-ink/80">
                  <span aria-hidden className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-pine text-xs font-bold text-white">
                    ✓
                  </span>
                  {p}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="h-built" className="mx-auto mt-24 max-w-6xl px-5 pb-24">
          <h2 id="h-built" className="text-center font-display text-2xl font-semibold">
            Built with
          </h2>
          <ul className="mt-6 flex flex-wrap justify-center gap-3">
            {PARTNERS.map((p) => (
              <li key={p.name} title={p.use} className="rounded-full border border-line bg-surface px-4 py-2 text-center">
                <span className="font-semibold">{p.name}</span>
                <span className="ml-2 text-sm text-sub">{p.use}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-sub">
          <span>🧝 GroupElf, made for Build Break</span>
          <div className="flex flex-wrap gap-5">
            <a href="/g/demo" className="inline-flex min-h-10 items-center text-ink underline underline-offset-4">
              Demo board
            </a>
            <a href="https://github.com/nhutnt05/Group-Elf" className="inline-flex min-h-10 items-center text-ink underline underline-offset-4">
              Source on GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
