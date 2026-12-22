import { describe, expect, test } from "vitest";
import { MIN_LANGUAGE_CONFIDENCE, VOICE_TIMEOUT_MS, readTranscript, remaining, transcriptParams } from "../../convex/../convex/lib/voice";
import { voiceFallback } from "../../convex/../convex/lib/notices";

describe("transcriptParams (AssemblyAI docs)", () => {
  test("STT-3.7 with language detection, audio by URL", () => {
    expect(transcriptParams("https://x.convex.cloud/api/storage/abc")).toEqual({
      audio: "https://x.convex.cloud/api/storage/abc",
      speech_models: ["assemblyai-stt-3-7"],
      language_detection: true,
    });
  });
});

describe("readTranscript", () => {
  test("completed text with its language", () => {
    expect(readTranscript({ status: "completed", text: "  Tao trả 1tr2 tiền gà tây ", language_code: "vi", language_confidence: 0.93 })).toEqual({
      ok: true,
      text: "Tao trả 1tr2 tiền gà tây",
      language: "vi",
    });
    expect(readTranscript({ status: "completed", text: "hi" })).toEqual({ ok: true, text: "hi", language: undefined });
  });

  test("errors, unfinished jobs, silence and unsure language fall back", () => {
    expect(readTranscript({ status: "error", error: "Unsupported file format" })).toEqual({ ok: false, reason: "assemblyai: Unsupported file format" });
    expect(readTranscript({ status: "error" })).toEqual({ ok: false, reason: "assemblyai: error" });
    expect(readTranscript({ status: "processing" }).ok).toBe(false);
    expect(readTranscript({ status: "completed", text: "   " })).toEqual({ ok: false, reason: "empty transcript" });
    expect(readTranscript({ status: "completed", text: null })).toEqual({ ok: false, reason: "empty transcript" });
    expect(readTranscript({ status: "completed", text: "x", language_confidence: MIN_LANGUAGE_CONFIDENCE - 0.1 }).ok).toBe(false);
  });

  test("very long transcripts are capped", () => {
    const r = readTranscript({ status: "completed", text: "a".repeat(5000) });
    expect(r.ok && r.text.length).toBe(2000);
  });
});

describe("budget", () => {
  test("30 s total; remaining never goes negative", () => {
    expect(VOICE_TIMEOUT_MS).toBe(30_000);
    expect(remaining(10_000, 4_000)).toBe(6_000);
    expect(remaining(10_000, 12_000)).toBe(0);
  });

  test("the fallback reply asks to type it, in VI and EN (docs/03 §3)", () => {
    expect(voiceFallback()).toBe("🙉 Couldn't hear that one, can you type it?");
    expect(voiceFallback("vi")).toContain("gõ chữ");
  });
});
