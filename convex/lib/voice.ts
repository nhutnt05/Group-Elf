// Voice notes (docs/03 §3). Pure helpers shared by the Node action and tests.
// AssemblyAI docs (2026-12-19):
//   https://www.assemblyai.com/docs/pre-recorded-audio/select-the-speech-model.md
//     `{ audio, speech_models: ["assemblyai-stt-3-7"], language_detection: true }`
//   https://www.assemblyai.com/docs/pre-recorded-audio/supported-languages.md
//     AssemblyAI-STT-3.7 lists English and "Vietnamese (`vi`)".
//   CAF (iMessage voice notes) is not listed anywhere; we send the file as-is
//   ("submit your file as-is, no transcoding needed") and fall back on error.

/** Whole budget for one voice note: fetch from Photon + store + transcribe. */
export const VOICE_TIMEOUT_MS = 30_000;
export const POLL_INTERVAL_MS = 1_000;
/** Below this, the transcript is too unsure to act on (money could be misheard). */
export const MIN_LANGUAGE_CONFIDENCE = 0.5;

export function transcriptParams(audioUrl: string) {
  return {
    audio: audioUrl,
    speech_models: ["assemblyai-stt-3-7"],
    language_detection: true,
  };
}

export type TranscriptLike = {
  status: string;
  text?: string | null;
  error?: string | null;
  language_code?: string | null;
  language_confidence?: number | null;
};

export type VoiceResult = { ok: true; text: string; language?: string } | { ok: false; reason: string };

/** Turns an AssemblyAI transcript into what the agent may use. */
export function readTranscript(t: TranscriptLike): VoiceResult {
  if (t.status === "error") return { ok: false, reason: `assemblyai: ${t.error ?? "error"}` };
  if (t.status !== "completed") return { ok: false, reason: `assemblyai status ${t.status}` };
  const text = (t.text ?? "").trim();
  if (!text) return { ok: false, reason: "empty transcript" };
  if (typeof t.language_confidence === "number" && t.language_confidence < MIN_LANGUAGE_CONFIDENCE) {
    return { ok: false, reason: `low language confidence ${t.language_confidence}` };
  }
  return { ok: true, text: text.slice(0, 2000), language: t.language_code ?? undefined };
}

/** Milliseconds left before `deadline`, never negative. */
export function remaining(deadline: number, now: number): number {
  return Math.max(0, deadline - now);
}
