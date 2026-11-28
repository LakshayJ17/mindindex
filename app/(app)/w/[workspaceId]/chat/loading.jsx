export default function ChatLoading() {
  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col" aria-busy="true" aria-label="Loading chat">
      <div className="border-b border-line">
        <div className="mx-auto flex h-12 max-w-3xl items-center px-4 sm:px-6">
          <div className="h-8 w-40 animate-pulse rounded-md bg-surface" />
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 sm:px-6">
        <div className="h-3 w-32 animate-pulse rounded bg-surface" />
        <div className="mt-5 h-10 w-3/4 animate-pulse rounded-lg bg-surface" />
        <div className="mt-3 h-4 w-1/2 animate-pulse rounded bg-surface" />
      </div>
      <div className="mx-auto w-full max-w-3xl px-4 pb-6 sm:px-6">
        <div className="h-14 animate-pulse rounded-2xl border border-line bg-surface" />
      </div>
    </div>
  );
}
