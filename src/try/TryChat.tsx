import { useMutation, useQuery } from "convex/react";
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { store } from "@/lib/format";
import { MAX_RECORD_MS, useRecorder } from "./useRecorder";

const CLIENT_KEY = "groupelf:try:client";
const PERSON_KEY = "groupelf:try:person";

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(15));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");
}

/** One random id per browser: the rate-limit key. Not tied to anything personal. */
function clientId(): string {
  const have = store.get(CLIENT_KEY);
  if (have && /^[A-Za-z0-9_-]{16,64}$/.test(have)) return have;
  const id = randomId();
  store.set(CLIENT_KEY, id);
  return id;
}

const STARTERS = [
  "@elf Dad wants noise-cancelling headphones, around $150",
  "@elf I paid $45 for flowers, split with everyone",
  "@elf dinner at Grandma's next Saturday 7pm",
  "@elf gift ideas for Emma under $40",
  "@elf who owes what?",
  "@elf wrap it up",
];

/**
 * "Try it now" (docs/08 A1): a pretend family chat on the landing page. Each
 * line goes through the same pipeline as iMessage; the board beside it updates.
 */
export function TryChat() {
  const feed = useQuery(api.webChat.feed);
  const send = useMutation(api.webChat.send);
  const uploadUrl = useMutation(api.webChat.generateUploadUrl);
  const [person, setPerson] = useState<string | null>(() => store.get(PERSON_KEY));
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [client] = useState(clientId);
  const list = useRef<HTMLOListElement>(null);

  const people = feed?.people ?? [];
  const me = people.find((p) => p.id === person) ?? people[0];

  const submit = async (args: { text?: string; audioStorageId?: Id<"_storage"> }) => {
    if (!me) return;
    setBusy(true);
    setError(null);
    try {
      const r = await send({ clientId: client, clientMessageId: randomId(), memberId: me.id, ...args });
      if (!r.ok) setError(r.reason);
      else if (args.text) setText("");
    } catch {
      setError("Couldn't send. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const sendVoice = async (audio: Blob) => {
    setBusy(true);
    setError(null);
    try {
      const up = await uploadUrl({ clientId: client });
      if (!up.ok) {
        setError(up.reason);
        return;
      }
      const res = await fetch(up.url, { method: "POST", headers: { "Content-Type": audio.type }, body: audio });
      if (!res.ok) throw new Error(String(res.status));
      const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
      await submit({ audioStorageId: storageId });
    } catch {
      setError("The recording didn't upload. Try again, or type it.");
    } finally {
      setBusy(false);
    }
  };
  const recorder = useRecorder((audio) => void sendVoice(audio));

  const entries = feed?.entries ?? [];
  const thinking = entries.some((e) => e.pending);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries.length, thinking]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) void submit({ text });
  };
  const micKey = (e: KeyboardEvent<HTMLButtonElement>, down: boolean) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (down && !e.repeat) void recorder.start();
    if (!down) recorder.stop();
  };

  const recording = recorder.state === "recording" || recorder.state === "starting";

  return (
    <section aria-label="Try GroupElf in a demo family chat" className="flex h-[600px] flex-col overflow-hidden rounded-3xl bg-night-800 ring-1 ring-night-700">
      <header className="border-b border-night-700 px-4 py-3">
        <p className="font-semibold">{feed?.groupName ?? "Carter Family 🎄"}</p>
        <div className="mt-2 flex items-center gap-2 text-sm">
          <span id="try-me" className="text-frost">
            You are
          </span>
          <div role="radiogroup" aria-labelledby="try-me" className="flex gap-1.5">
            {people.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={me?.id === p.id}
                onClick={() => {
                  setPerson(p.id);
                  store.set(PERSON_KEY, p.id);
                }}
                className="min-h-8 rounded-full px-3 text-frost ring-1 ring-night-700 hover:text-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold aria-checked:bg-[#0A84FF] aria-checked:text-white aria-checked:ring-0"
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
      </header>

      <ol ref={list} aria-live="polite" className="flex-1 space-y-2 overflow-y-auto px-4 py-4 [color-scheme:dark]">
        {feed === undefined && <li className="text-sm text-frost">Opening the chat…</li>}
        {feed === null && <li className="text-sm text-frost">The demo is resetting. It's back in a minute.</li>}
        {feed && entries.length === 0 && (
          <li className="text-sm text-frost">
            <p>Start with one of these, or say anything with “@elf”:</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {STARTERS.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => setText(s)}
                    className="rounded-2xl bg-night px-3 py-1.5 text-left text-cream ring-1 ring-night-700 hover:ring-frost focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </li>
        )}
        {entries.map((e) => {
          const mine = e.from === "member" && e.memberId === me?.id;
          return (
            <li key={e.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
              {!mine && <span className="mb-0.5 px-1 text-xs text-frost">{e.name}</span>}
              <p
                className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[15px] leading-snug ${
                  e.from === "elf"
                    ? "rounded-bl-md bg-cream text-ink"
                    : mine
                      ? "rounded-br-md bg-[#0A84FF] text-white"
                      : "rounded-bl-md bg-night-700 text-cream"
                }`}
              >
                {e.voice && <span className="mr-1" aria-label="Voice note, transcribed:">🎙️</span>}
                {e.voice && e.text === "🎙️ Voice note" ? "Voice note" : e.text}
              </p>
            </li>
          );
        })}
        {thinking && (
          <li className="flex items-center gap-2 px-1 text-xs text-frost">
            <span aria-hidden className="flex gap-1">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-1.5 w-1.5 rounded-full bg-frost motion-safe:animate-pulse" style={{ animationDelay: `${i * 150}ms` }} />
              ))}
            </span>
            GroupElf is on it
          </li>
        )}
      </ol>

      <form onSubmit={onSubmit} className="border-t border-night-700 p-3">
        {error && (
          <p role="alert" className="mb-2 px-1 text-sm text-gold">
            {error}
          </p>
        )}
        {recording && (
          <p className="mb-2 px-1 text-sm text-holly" aria-live="assertive">
            ● Recording {Math.floor(recorder.elapsed / 1000)}s / {MAX_RECORD_MS / 1000}s. Let go to send.
          </p>
        )}
        {recorder.state === "denied" && <p className="mb-2 px-1 text-sm text-gold">Microphone blocked. Allow it in the browser, or type.</p>}
        <div className="flex items-center gap-2">
          <label htmlFor="try-input" className="sr-only">
            Message as {me?.name ?? "a family member"}
          </label>
          <input
            id="try-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={500}
            autoComplete="off"
            disabled={!me}
            placeholder={me ? `Say “@elf …” as ${me.name}` : "Say “@elf …”"}
            className="min-h-11 min-w-0 flex-1 rounded-full bg-night px-4 text-[16px] text-cream ring-1 ring-night-700 placeholder:text-frost focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          />
          {recorder.state !== "unsupported" && (
            <button
              type="button"
              aria-label={recording ? "Recording. Release to send" : "Hold to record a voice note"}
              aria-pressed={recording}
              disabled={busy || !me}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                void recorder.start();
              }}
              onPointerUp={recorder.stop}
              onPointerCancel={recorder.stop}
              onKeyDown={(e) => micKey(e, true)}
              onKeyUp={(e) => micKey(e, false)}
              onContextMenu={(e) => e.preventDefault()}
              className={`flex h-11 w-11 shrink-0 touch-none select-none items-center justify-center rounded-full text-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold disabled:opacity-40 ${
                recording ? "bg-holly text-cream" : "bg-night text-cream ring-1 ring-night-700 hover:ring-frost"
              }`}
            >
              <span aria-hidden>🎙️</span>
            </button>
          )}
          <button
            type="submit"
            disabled={busy || !text.trim() || !me}
            className="min-h-11 shrink-0 rounded-full bg-holly px-4 text-sm font-semibold text-cream hover:bg-holly/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold disabled:opacity-40"
          >
            Send
          </button>
        </div>
        <p className="mt-2 px-1 text-xs text-frost">
          Public demo: other visitors see what you type here, and it's erased every hour. 20 messages per 10 minutes.
        </p>
      </form>
    </section>
  );
}
