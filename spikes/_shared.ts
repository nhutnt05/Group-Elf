// Shared helpers for the Day-1 gate spikes (docs/01 §5). Not product code.
//
// Credentials come from the environment, which Spectrum reads by itself:
//   SPECTRUM_PROJECT_ID, SPECTRUM_PROJECT_SECRET
// Doc: https://photon.codes/docs/spectrum-ts/getting-started.md
//   "omit them and let Spectrum read `SPECTRUM_PROJECT_ID` and
//    `SPECTRUM_PROJECT_SECRET` from the environment."
import { Spectrum } from "spectrum-ts";
import { imessage } from "spectrum-ts/providers/imessage";

export async function createApp() {
  if (!process.env.SPECTRUM_PROJECT_ID || !process.env.SPECTRUM_PROJECT_SECRET) {
    throw new Error(
      "Set SPECTRUM_PROJECT_ID and SPECTRUM_PROJECT_SECRET in spikes/.env.spike (see docs/07_DAY1_RESULTS.md)",
    );
  }
  return await Spectrum({ providers: [imessage.config()] });
}

// Privacy rule (AGENTS.md): never print a full phone number or sender id.
// Shows enough to tell two people apart in a terminal.
export function mask(id: string | undefined): string {
  if (!id) return "unknown";
  if (id.length <= 6) return "***";
  return `${id.slice(0, 4)}…${id.slice(-2)}`;
}

export function stamp(): string {
  return new Date().toISOString();
}
