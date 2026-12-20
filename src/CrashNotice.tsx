/** Shown by Sentry.ErrorBoundary when rendering fails. */
export function CrashNotice() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-6 text-center text-ink">
      <div>
        <h1 className="text-2xl font-bold">The board hit an error</h1>
        <p className="mt-2 text-sub">Reload the page. Your group's data is safe.</p>
      </div>
    </div>
  );
}
