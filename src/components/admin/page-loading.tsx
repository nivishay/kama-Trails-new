// Shown while an admin page loads on the server, so a click gives feedback right away. A
// loading.tsx only covers navigation between its DIRECT children, so each route level that has
// sub-pages re-exports this one.
export function PageLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-live="polite"
      aria-label="טוען"
    >
      <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className="h-24 animate-pulse rounded-xl border border-border bg-muted/60"
          />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-xl border border-border bg-muted/60" />
      <span className="sr-only">טוען…</span>
    </div>
  );
}
