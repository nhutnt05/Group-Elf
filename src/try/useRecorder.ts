import { useCallback, useEffect, useRef, useState } from "react";

export const MAX_RECORD_MS = 30_000;
const MIN_RECORD_MS = 600;
// Chrome/Firefox record webm/opus, Safari mp4/aac; AssemblyAI takes both.
const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

export type RecorderState = "idle" | "starting" | "recording" | "denied" | "unsupported";

/** Hold-to-talk recorder: start() on press, stop() on release → audio Blob. */
export function useRecorder(onDone: (audio: Blob) => void) {
  const [state, setState] = useState<RecorderState>(() =>
    typeof window !== "undefined" && "MediaRecorder" in window && "mediaDevices" in navigator ? "idle" : "unsupported",
  );
  const [elapsed, setElapsed] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const released = useRef(false);
  const startedAt = useRef(0);
  const done = useRef(onDone);
  done.current = onDone;

  const stop = useCallback(() => {
    released.current = true;
    if (rec.current?.state === "recording") rec.current.stop();
  }, []);

  const start = useCallback(async () => {
    if (state === "unsupported" || rec.current) return;
    released.current = false;
    setState("starting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setState("denied");
      return;
    }
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const r = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: BlobPart[] = [];
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      rec.current = null;
      setState("idle");
      setElapsed(0);
      if (Date.now() - startedAt.current >= MIN_RECORD_MS && chunks.length) {
        done.current(new Blob(chunks, { type: (r.mimeType || mimeType || "audio/webm").split(";")[0] }));
      }
    };
    rec.current = r;
    startedAt.current = Date.now();
    r.start();
    setState("recording");
    // Let go before the mic opened: stop right away (too short → dropped).
    if (released.current) r.stop();
  }, [state]);

  useEffect(() => {
    if (state !== "recording") return;
    const t = window.setInterval(() => {
      const ms = Date.now() - startedAt.current;
      setElapsed(ms);
      if (ms >= MAX_RECORD_MS) stop();
    }, 200);
    return () => window.clearInterval(t);
  }, [state, stop]);

  useEffect(() => () => rec.current?.stream.getTracks().forEach((t) => t.stop()), []);

  return { state, elapsed, start, stop };
}
