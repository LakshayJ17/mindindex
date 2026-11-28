export default function JoinLoading() {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-14" aria-busy="true" aria-label="Loading">
      <div className="h-72 w-full max-w-md animate-pulse rounded-2xl border border-line bg-bg-raised" />
    </div>
  );
}
