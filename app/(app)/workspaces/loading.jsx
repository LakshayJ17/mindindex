export default function WorkspacesLoading() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-14" aria-busy="true" aria-label="Loading">
      <div className="h-3 w-24 animate-pulse rounded bg-surface" />
      <div className="mt-4 h-11 w-72 max-w-full animate-pulse rounded-lg bg-surface" />
      <div className="mt-4 h-4 w-96 max-w-full animate-pulse rounded bg-surface" />
      <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-32 animate-pulse rounded-2xl border border-line bg-bg-raised" />
        ))}
      </div>
    </div>
  );
}
