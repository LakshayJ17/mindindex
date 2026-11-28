"use client";

import { useActionState } from "react";
import { Clock, Loader2, X } from "lucide-react";
import { cancelJoinRequest } from "@/lib/actions/workspaces";
import FormStatus from "@/components/workspaces/FormStatus";
import { ROLE_LABELS } from "@/lib/constants";
import { formatDate } from "@/lib/format";

function PendingRequest({ request }) {
  const [state, formAction, pending] = useActionState(cancelJoinRequest, {});
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
      <Clock className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{request.workspaceName}</p>
        <p className="text-xs text-fg-subtle">
          Waiting for an admin · asked to join as {ROLE_LABELS[request.role].toLowerCase()} on{" "}
          <time dateTime={request.createdAt} suppressHydrationWarning>
            {formatDate(request.createdAt)}
          </time>
        </p>
      </div>
      <form action={formAction}>
        <input type="hidden" name="requestId" value={request.id} />
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
        >
          {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <X className="size-3.5" aria-hidden="true" />}
          Cancel request
        </button>
      </form>
      <FormStatus state={state} className="w-full" />
    </li>
  );
}

export default function MyRequests({ requests }) {
  const pending = requests.filter((r) => r.status === "pending");
  const declined = requests.filter((r) => r.status === "rejected").slice(0, 3);
  if (pending.length === 0 && declined.length === 0) return null;

  return (
    <section aria-labelledby="requests-heading" className="mt-12">
      <h2 id="requests-heading" className="text-sm font-medium">
        Your requests
      </h2>
      <ul className="mt-3 space-y-2">
        {pending.map((r) => (
          <PendingRequest key={r.id} request={r} />
        ))}
        {declined.map((r) => (
          <li key={r.id} className="rounded-xl border border-line px-4 py-3 text-sm text-fg-muted">
            Your request to join <span className="text-fg">{r.workspaceName}</span> was declined.
          </li>
        ))}
      </ul>
    </section>
  );
}
