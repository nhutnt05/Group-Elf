"use node";
// AssemblyAI — voice notes → text (docs/03 §3). Package `assemblyai`, env ASSEMBLYAI_API_KEY.
// Docs: https://www.assemblyai.com/docs/pre-recorded-audio/getting-started/transcribe-an-audio-file.md
//   `const client = new AssemblyAI({ apiKey: process.env.ASSEMBLYAI_API_KEY })`
//   `client.transcripts.transcribe({ audio, ... })` "queues a transcription job and polls it
//   until the status is completed or error"; polling options `pollingInterval`, `pollingTimeout`
//   (installed SDK 4.44: `transcribe(params, options?: PollingOptions)`).
import { AssemblyAI } from "assemblyai";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { type ActionCtx, env } from "../_generated/server";
import { POLL_INTERVAL_MS, VOICE_TIMEOUT_MS, type VoiceResult, readTranscript, remaining, transcriptParams } from "../lib/voice";
import { readAttachment } from "./photon";

export async function transcribeUrl(audioUrl: string, timeoutMs: number): Promise<VoiceResult> {
  const apiKey = env.ASSEMBLYAI_API_KEY;
  if (!apiKey) return { ok: false, reason: "ASSEMBLYAI_API_KEY is not set" };
  if (timeoutMs < 2 * POLL_INTERVAL_MS) return { ok: false, reason: "timeout before transcription" };
  const client = new AssemblyAI({ apiKey });
  const transcript = await client.transcripts.transcribe(transcriptParams(audioUrl), {
    pollingInterval: POLL_INTERVAL_MS,
    pollingTimeout: timeoutMs,
  });
  return readTranscript(transcript);
}

/** Web chat voice note: the browser already uploaded it to Convex storage. */
export async function transcribeStoredAudio(
  ctx: ActionCtx,
  messageId: Id<"messages">,
  storageId: Id<"_storage">,
): Promise<VoiceResult> {
  const deadline = Date.now() + VOICE_TIMEOUT_MS;
  try {
    const url = await ctx.storage.getUrl(storageId);
    if (!url) return { ok: false, reason: "no storage URL" };
    const result = await transcribeUrl(url, remaining(deadline, Date.now()));
    if (result.ok) await ctx.runMutation(internal.agent.data.saveVoice, { messageId, transcript: result.text });
    return result;
  } catch (err) {
    return { ok: false, reason: (err instanceof Error ? err.message : String(err)).slice(0, 300) };
  }
}

/**
 * Photon voice note → Convex file storage → AssemblyAI (EN/VI detection) →
 * transcript saved on the message. All within VOICE_TIMEOUT_MS.
 */
export async function transcribeVoiceNote(
  ctx: ActionCtx,
  messageId: Id<"messages">,
  attachment: { id: string; mimeType: string; line?: string },
): Promise<VoiceResult> {
  const deadline = Date.now() + VOICE_TIMEOUT_MS;
  try {
    const file = await readAttachment(attachment.id, attachment.line);
    if (!file) return { ok: false, reason: "attachment not found on Photon" };
    const storageId = await ctx.storage.store(new Blob([file.bytes], { type: file.mimeType || attachment.mimeType }));
    await ctx.runMutation(internal.agent.data.saveVoice, { messageId, audioStorageId: storageId });
    const url = await ctx.storage.getUrl(storageId);
    if (!url) return { ok: false, reason: "no storage URL" };

    const result = await transcribeUrl(url, remaining(deadline, Date.now()));
    if (result.ok) await ctx.runMutation(internal.agent.data.saveVoice, { messageId, transcript: result.text });
    return result;
  } catch (err) {
    // pollingTimeout exceeded, network, unsupported format, Photon errors…
    return { ok: false, reason: (err instanceof Error ? err.message : String(err)).slice(0, 300) };
  }
}
