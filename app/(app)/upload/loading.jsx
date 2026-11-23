export default function UploadLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14" aria-busy="true" aria-label="Loading">
      <div className="grid gap-14 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-16">
        <div>
          <div className="h-3 w-16 animate-pulse rounded bg-surface" />
          <div className="mt-4 h-11 w-72 max-w-full animate-pulse rounded-lg bg-surface" />
          <div className="mt-4 h-4 w-96 max-w-full animate-pulse rounded bg-surface" />
          <div className="mt-8 h-96 animate-pulse rounded-2xl border border-line bg-bg-raised" />
        </div>
        <div className="space-y-3">
          <div className="h-4 w-24 animate-pulse rounded bg-surface" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg bg-surface/70" />
          ))}
        </div>
      </div>
    </div>
  );
}
