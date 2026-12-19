import { useEffect } from "react";

const STEPS = [
  "Add the GroupElf line to your family's iMessage group.",
  "Say hello. GroupElf answers with a privacy note and your board link.",
  "Talk as usual. Mention @elf for wishes, shared costs and plans, or send a voice note.",
];

const PRIVACY = [
  "Phone numbers are never stored. Members are kept as a one-way code and a display name.",
  "Say “@elf stop” to pause it, “@elf forget me” to erase what it knows about you.",
  "No price alerts at night: proactive messages wait for the morning.",
  "The board hides claims on your own wishes, so gifts stay a surprise.",
];

const PARTNERS = [
  { name: "Convex", use: "database, live board, jobs" },
  { name: "Photon", use: "iMessage in and out" },
  { name: "Mastra", use: "the agent and its tools" },
  { name: "AssemblyAI", use: "voice notes to text" },
  { name: "Firecrawl", use: "prices from product links" },
  { name: "Anchor Browser", use: "prices from stubborn shops" },
];

export function Landing() {
  useEffect(() => {
    document.title = "GroupElf: your group chat, organized";
  }, []);
  return (
    <div className="min-h-screen bg-night text-cream">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <span className="font-bold">GroupElf</span>
        <a href="/g/demo" className="rounded-full bg-holly px-4 py-2 text-sm font-semibold text-cream hover:bg-holly/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold">
          Open the demo board
        </a>
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-20">
        <section className="grid items-center gap-12 pt-8 md:grid-cols-[1.1fr_1fr] md:pt-16">
          <div>
            <h1 className="text-[2.5rem] font-extrabold leading-[1.05] tracking-tight sm:text-6xl">Your group chat, organized ✨</h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-frost">
              GroupElf lives in your family's iMessage group. Say it once in the chat, and the wishlists, shared costs and
              plans land on one live board everyone can open.
            </p>
          </div>

          {/* The whole product in one picture: a chat line becomes a gift tag. */}
          <figure aria-label="A chat message becomes a wishlist item" className="mx-auto w-full max-w-xs">
            <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-[#0A84FF] px-4 py-2.5 text-[15px] leading-snug text-white">
              @elf mẹ thích khăn len đỏ, tầm 500k
            </div>
            <div className="mt-2 w-fit max-w-[85%] rounded-2xl rounded-bl-md bg-night-800 px-4 py-2.5 text-[15px] leading-snug">
              Đã thêm “khăn len đỏ” cho Mẹ, ngân sách 500.000 ₫ 🎁
            </div>
            <div className="mt-6 flex flex-col items-center">
              <span aria-hidden className="h-6 w-px bg-holly" />
              <div className="gift-tag w-56 rounded-b-2xl bg-cream px-4 pb-4 pt-8 text-ink shadow-[0_10px_24px_-12px_rgb(0_0_0/0.6)]">
                <p className="text-sm text-ink/60">For Mẹ</p>
                <p className="text-lg font-semibold">Khăn len đỏ</p>
                <p className="tabular mt-1 text-sm text-ink/70">Budget 500.000 ₫</p>
              </div>
            </div>
          </figure>
        </section>

        <section aria-labelledby="h-add" className="mt-24">
          <h2 id="h-add" className="text-2xl font-bold">
            Add GroupElf to your iMessage group
          </h2>
          <ol className="mt-6 grid gap-6 sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s} className="border-t-2 border-holly pt-3">
                <span className="tabular text-sm font-bold text-gold">{i + 1}</span>
                <p className="mt-1 leading-relaxed">{s}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="h-privacy" className="mt-20 max-w-2xl">
          <h2 id="h-privacy" className="text-2xl font-bold">
            Private by default
          </h2>
          <ul className="mt-5 space-y-3 text-frost">
            {PRIVACY.map((p) => (
              <li key={p} className="flex gap-3 leading-relaxed">
                <span aria-hidden className="text-pine">
                  ✓
                </span>
                {p}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="h-built" className="mt-20">
          <h2 id="h-built" className="text-2xl font-bold">
            Built with
          </h2>
          <ul className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
            {PARTNERS.map((p) => (
              <li key={p.name}>
                <p className="font-semibold">{p.name}</p>
                <p className="text-sm text-frost">{p.use}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
