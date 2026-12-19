"use node";
// Sentry for Convex Node actions (docs/03 §8). Errors only, ids only: no
// message text, no phone numbers, no request data, no breadcrumbs.
// Docs: https://docs.sentry.io/platforms/javascript/guides/node/ (SDK 11.x).
// A Convex action is not a long-running server, so there is no instrument
// file: we init lazily on the first error, skip OpenTelemetry and the default
// integrations (manual captureException only), and flush before returning.
import * as Sentry from "@sentry/node";
import { env } from "../_generated/server";

let ready: boolean | null = null;

function init(): boolean {
  if (ready !== null) return ready;
  const dsn = env.SENTRY_DSN;
  ready = !!dsn;
  if (!dsn) return false;
  Sentry.init({
    dsn,
    environment: env.SENTRY_ENVIRONMENT ?? "development",
    defaultIntegrations: false,
    enableOpenTelemetrySetup: false,
    tracesSampleRate: 0,
    dataCollection: { userInfo: false },
    beforeSend(event) {
      delete event.request;
      delete event.user;
      delete event.extra;
      delete event.contexts;
      event.breadcrumbs = [];
      return event;
    },
  });
  return true;
}

/** Where it failed plus Convex ids. Never names, message text or targets. */
export type ErrorTags = Record<string, string | number | undefined>;

/**
 * Reports an error and waits (≤ 2 s) for it to be sent. `keepMessage: false`
 * sends only the error's type, for errors whose text may hold user data or a
 * DM target (e.g. Photon send failures).
 */
export async function captureError(err: unknown, tags: ErrorTags, opts: { keepMessage?: boolean } = {}): Promise<void> {
  if (!init()) return;
  try {
    const name = err instanceof Error ? err.name : typeof err;
    const reported =
      opts.keepMessage === false
        ? Object.assign(new Error(`${String(tags.where ?? "error")} (${name})`), { name })
        : err instanceof Error
          ? err
          : new Error(String(err).slice(0, 300));
    Sentry.withScope((scope) => {
      for (const [k, v] of Object.entries(tags)) if (v !== undefined) scope.setTag(k, String(v));
      Sentry.captureException(reported);
    });
    await Sentry.flush(2000);
  } catch {
    /* reporting must never break the action */
  }
}
