export default function SettingsLoading() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14" aria-busy="true" aria-label="Loading">
      <div className="h-3 w-24 animate-pulse rounded bg-surface" />
      <div className="mt-4 h-11 w-48 animate-pulse rounded-lg bg-surface" />
      <div className="mt-10 h-12 animate-pulse rounded-xl bg-surface" />
      <div className="mt-12 space-y-3">
        <div className="h-4 w-20 animate-pulse rounded bg-surface" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-12 animate-pulse rounded-lg bg-surface/70" />
        ))}
      </div>
    </div>
  );
}
