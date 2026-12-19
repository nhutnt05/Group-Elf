// Sentry for the web board (docs/03 §8). Imported first in main.tsx, as the
// Sentry React guide asks. Errors only: no tracing, no session replay (replay
// would record names on the board), no user data. Off when VITE_SENTRY_DSN
// is not set. Docs: https://docs.sentry.io/platforms/javascript/guides/react/
import * as Sentry from "@sentry/react";
import { scrubUrl } from "@/lib/scrub";

const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;

if (dsn) {
  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    tracesSampleRate: 0,
    dataCollection: { userInfo: false },
    beforeSend(event) {
      delete event.user;
      if (event.request) event.request = { url: event.request.url ? scrubUrl(event.request.url) : undefined };
      return event;
    },
    beforeBreadcrumb(crumb) {
      // Navigation and fetch breadcrumbs carry URLs; console ones may carry text.
      if (crumb.category === "console" || crumb.category === "ui.input") return null;
      if (crumb.data) {
        for (const key of ["url", "from", "to"]) {
          const v = crumb.data[key];
          if (typeof v === "string") crumb.data[key] = scrubUrl(v);
        }
      }
      return crumb;
    },
  });
}
