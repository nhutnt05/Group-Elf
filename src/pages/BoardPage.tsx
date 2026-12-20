import { useQuery } from "convex/react";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { ActivityFeed } from "@/board/ActivityFeed";
import { BalanceBars } from "@/board/BalanceBars";
import { BoardHeader } from "@/board/BoardHeader";
import { Board, type BoardCtx, useBoard, useNewIds, useSticky } from "@/board/context";
import { EmptyState, Say } from "@/board/EmptyState";
import { EventTimeline } from "@/board/EventTimeline";
import { ExpenseTable } from "@/board/ExpenseTable";
import { SettleUpList } from "@/board/SettleUpList";
import { SnowLayer } from "@/board/Snow";
import { useSnow } from "@/board/useSnow";
import { WishlistColumn } from "@/board/WishlistColumn";
import { WrappedCard } from "@/board/WrappedCard";
import { formatAmount, store } from "@/lib/format";
import { getParam, setParam } from "@/lib/router";

const TABS = [
  { id: "wishes", label: "Wishlists", icon: "🎁" },
  { id: "money", label: "Money", icon: "💸" },
  { id: "events", label: "Events", icon: "📅" },
  { id: "activity", label: "Activity", icon: "⚡" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const meKey = (token: string) => `groupelf:me:${token}`;
const HOUR = 60 * 60 * 1000;

/** "Now − 2 h", rounded down to the hour and refreshed hourly: keeps board.events cacheable. */
function useEventsFrom() {
  const calc = () => Math.floor(Date.now() / HOUR) * HOUR - 2 * HOUR;
  const [from, setFrom] = useState(calc);
  useEffect(() => {
    const t = window.setInterval(() => setFrom(calc()), 5 * 60 * 1000);
    return () => window.clearInterval(t);
  }, []);
  return from;
}

/**
 * The board. `embedded` = shown inside the landing page next to the "Try it
 * now" chat: no page chrome, and the "I am…" choice stays out of the URL.
 */
export function BoardPage({ shareToken, embedded = false }: { shareToken: string; embedded?: boolean }) {
  const group = useQuery(api.board.getGroup, { shareToken });
  const wrapped = useQuery(api.board.wrapped, { shareToken });
  const snow = useSnow();
  const [picked, setPicked] = useState<string | null>(() => (embedded ? null : getParam("me")) ?? store.get(meKey(shareToken)));
  const [tab, setTab] = useState<Tab>("wishes");

  // Only a member of this group counts as "me"; a stale or foreign id is ignored.
  const me = (group?.members.find((m) => m.id === picked)?.id ?? null) as Id<"members"> | null;
  const pick = (id: Id<"members"> | null) => {
    setPicked(id);
    store.set(meKey(shareToken), id);
    if (!embedded) setParam("me", id);
  };
  useEffect(() => {
    if (!embedded && group && me && getParam("me") !== me) setParam("me", me);
  }, [embedded, group, me]);
  useEffect(() => {
    if (group && !embedded) document.title = `${group.name} · GroupElf`;
  }, [embedded, group]);

  const wishlists = useSticky(useQuery(api.board.wishlists, { shareToken, viewerMemberId: me ?? undefined }));
  const balances = useQuery(api.board.balances, { shareToken });
  const events = useSticky(useQuery(api.board.events, { shareToken, from: useEventsFrom() }));
  const activity = useQuery(api.board.activity, { shareToken, limit: 30 });

  const freshItems = useNewIds(useMemo(() => wishlists?.flatMap((c) => c.items.map((i) => i.id)), [wishlists]));
  const freshExpenses = useNewIds(useMemo(() => balances?.expenses.map((e) => e.id), [balances]));
  const freshEvents = useNewIds(useMemo(() => events?.map((e) => e.id), [events]));
  const freshActivity = useNewIds(useMemo(() => activity?.map((a) => a.id), [activity]));
  const [unseen, setUnseen] = useState(0);
  useEffect(() => {
    if (tab === "activity") setUnseen(0);
    else if (freshActivity.size) setUnseen((n) => n + freshActivity.size);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activity, tab]);

  if (group === undefined) return embedded ? <Loading /> : <BoardSkeleton />;
  if (group === null) return embedded ? <p className="p-6 text-sub">The demo board is resetting. It's back in a minute.</p> : <BadLink />;

  const ctx: BoardCtx = {
    shareToken,
    currency: group.currency,
    locale: group.locale,
    timezone: group.timezone,
    me,
    members: group.members,
  };

  return (
    <Board.Provider value={ctx}>
      {snow.on && !embedded && <SnowLayer />}
      <div className={embedded ? "bg-canvas text-ink" : "min-h-screen bg-canvas text-ink"}>
        {group.isDemo && !embedded && (
          <p className="bg-[#FFF4D6] px-4 py-1.5 text-center text-sm font-medium text-[#7C4A03]">Demo board. It resets every hour.</p>
        )}
        <div className="mx-auto max-w-6xl">
          <BoardHeader name={group.name} paused={group.paused} snow={snow} onPick={pick} embedded={embedded} />
          {wrapped && (
            <div className="px-4 pb-5 sm:px-6">
              <WrappedCard card={wrapped} />
            </div>
          )}

          <nav className="sticky top-0 z-20 bg-canvas/85 px-3 py-2 backdrop-blur sm:px-5">
            <div role="tablist" aria-label="Board sections" className="flex w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 [scrollbar-width:none] sm:w-fit">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-controls={`panel-${t.id}`}
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className="relative flex min-h-10 flex-1 shrink-0 items-center justify-center gap-1 rounded-full px-1.5 text-[13px] font-medium text-sub transition-colors hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink aria-selected:bg-ink aria-selected:text-white sm:flex-none sm:gap-1.5 sm:px-4 sm:text-sm"
                >
                  <span aria-hidden>{t.icon}</span>
                  {t.label}
                  {t.id === "activity" && unseen > 0 && (
                    <span className="tabular absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-holly px-1 text-center text-[10px] font-bold leading-4 text-white">
                      {unseen}
                      <span className="sr-only"> new</span>
                    </span>
                  )}
                </button>
              ))}
            </div>
          </nav>

          <main className="px-4 pb-16 pt-6 sm:px-6">
            <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
              {tab === "wishes" && <WishesPanel wishlists={wishlists} fresh={freshItems} embedded={embedded} />}
              {tab === "money" && <MoneyPanel balances={balances} fresh={freshExpenses} />}
              {tab === "events" && <EventsPanel events={events} fresh={freshEvents} />}
              {tab === "activity" && <ActivityPanel activity={activity} fresh={freshActivity} />}
            </div>
          </main>
        </div>
      </div>
    </Board.Provider>
  );
}

type Q<K extends keyof typeof api.board> = (typeof api.board)[K]["_returnType"] | undefined;

function WishesPanel({ wishlists, fresh, embedded }: { wishlists: Q<"wishlists">; fresh: Set<string>; embedded: boolean }) {
  // Next to the Try-it-now chat the board is narrow: one column, and the
  // person whose list just changed moves to the top so the change is seen.
  const [touched, setTouched] = useState<string[]>([]);
  useEffect(() => {
    if (!embedded || !wishlists || fresh.size === 0) return;
    const hit = wishlists.filter((c) => c.items.some((i) => fresh.has(i.id))).map((c) => c.member.id as string);
    if (hit.length) setTouched((t) => [...hit, ...t.filter((id) => !hit.includes(id))]);
  }, [embedded, wishlists, fresh]);
  if (!wishlists) return <Loading />;
  if (wishlists.every((c) => c.items.length === 0))
    return (
      <EmptyState icon="🎁">
        No wishes yet. Say <Say>@elf Mom wants a red scarf</Say> or paste a product link in your chat.
      </EmptyState>
    );
  const rank = (id: string) => {
    const i = touched.indexOf(id);
    return i === -1 ? touched.length : i;
  };
  // Embedded: the list that just changed first, then lists with wishes, then empty ones.
  const columns = embedded
    ? [...wishlists].sort((a, b) => rank(a.member.id) - rank(b.member.id) || Number(b.items.length > 0) - Number(a.items.length > 0))
    : wishlists;
  return (
    <div
      className={
        embedded
          ? "grid gap-x-6 gap-y-8 sm:grid-cols-2"
          : "flex flex-col gap-8 sm:-mx-6 sm:flex-row sm:overflow-x-auto sm:px-6 sm:pb-4 sm:[scroll-snap-type:x_mandatory]"
      }
    >
      {columns.map((c) => (
        <WishlistColumn key={c.member.id} member={c.member} items={c.items} fresh={fresh} fluid={embedded} />
      ))}
    </div>
  );
}

function MoneyPanel({ balances, fresh }: { balances: Q<"balances">; fresh: Set<string> }) {
  if (!balances) return <Loading />;
  if (balances.expenses.length === 0)
    return (
      <EmptyState icon="💸">
        No shared costs yet. Say <Say>@elf I paid 300k for flowers</Say> in your chat.
      </EmptyState>
    );
  return <MoneyBody balances={balances} fresh={fresh} />;
}

function MoneyBody({ balances, fresh }: { balances: NonNullable<Q<"balances">>; fresh: Set<string> }) {
  return (
    <div className="grid gap-10 md:grid-cols-2">
      <div className="space-y-8">
        <TotalSpent totalMinor={balances.totalMinor} count={balances.expenses.length} />
        <section aria-labelledby="h-settle">
          <h2 id="h-settle" className="mb-3 font-display text-xl font-semibold tracking-tight">
            Settle up
          </h2>
          <SettleUpList transfers={balances.transfers} />
        </section>
        {balances.nets.length > 0 && (
          <section aria-labelledby="h-nets">
            <h2 id="h-nets" className="mb-3 font-display text-xl font-semibold tracking-tight">
              Who's up, who's down
            </h2>
            <BalanceBars nets={balances.nets} />
          </section>
        )}
      </div>
      <section aria-labelledby="h-exp">
        <h2 id="h-exp" className="mb-1 font-display text-xl font-semibold tracking-tight">
          Expenses
        </h2>
        <p className="mb-3 text-xs text-sub">
          Wrong one? Say <Say>@elf undo</Say> in your chat.
        </p>
        <ExpenseTable expenses={balances.expenses} fresh={fresh} />
      </section>
    </div>
  );
}

function TotalSpent({ totalMinor, count }: { totalMinor: number; count: number }) {
  const ctx = useBoard();
  return (
    <div>
      <p className="text-sm text-sub">Spent together</p>
      <p className="tabular font-display text-5xl font-semibold tracking-[-0.03em]">{formatAmount(totalMinor, ctx.currency, ctx.locale)}</p>
      <p className="text-sm text-sub">
        across {count} {count === 1 ? "expense" : "expenses"}
      </p>
    </div>
  );
}

function EventsPanel({ events, fresh }: { events: Q<"events">; fresh: Set<string> }) {
  if (!events) return <Loading />;
  if (events.length === 0)
    return (
      <EmptyState icon="📅">
        Nothing planned. Say <Say>@elf dinner at grandma's next Saturday 7pm</Say> in your chat.
      </EmptyState>
    );
  return <EventTimeline events={events} fresh={fresh} />;
}

function ActivityPanel({ activity, fresh }: { activity: Q<"activity">; fresh: Set<string> }) {
  if (!activity) return <Loading />;
  if (activity.length === 0)
    return <EmptyState icon="⚡">Everything GroupElf does in your chat shows up here as it happens.</EmptyState>;
  return <ActivityFeed rows={activity} fresh={fresh} />;
}

function Loading() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-20 rounded-2xl bg-line/60 motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

function BoardSkeleton() {
  return (
    <div className="min-h-screen bg-canvas px-4 pt-16 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <div className="h-10 w-2/3 rounded-xl bg-line/60 motion-safe:animate-pulse" />
        <div className="mt-8">
          <Loading />
        </div>
      </div>
    </div>
  );
}

function BadLink() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-6 text-center text-ink">
      <div className="max-w-sm">
        <p aria-hidden className="text-4xl">
          🧝
        </p>
        <h1 className="mt-4 font-display text-2xl font-semibold">This board link doesn't open a board</h1>
        <p className="mt-2 text-sub">Copy the link again from the GroupElf welcome message in your chat.</p>
        <a href="/" className="mt-6 inline-block text-sm font-medium text-ink underline underline-offset-4">
          What is GroupElf?
        </a>
      </div>
    </div>
  );
}
