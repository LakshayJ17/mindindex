"use client";

import { useActionState, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { decideRequest } from "@/lib/actions/workspaces";
import FormStatus, { selectClass } from "@/components/workspaces/FormStatus";
import { ROLE_LABELS } from "@/lib/constants";
import LocalTime from "@/components/LocalTime";

function RequestRow({ workspaceId, request, source }) {
  const [state, formAction, pending] = useActionState(decideRequest, {});
  const [role, setRole] = useState(request.role);

  return (
    <li className="py-3">
      <form action={formAction} className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <input type="hidden" name="requestId" value={request.id} />
        <div className="min-w-0 flex-1 basis-full sm:basis-0">
          <p className="truncate text-sm" title={request.email}>
            {request.email || "Unknown"}
          </p>
          <p className="text-xs text-fg-subtle">
            Asked <LocalTime iso={request.createdAt} format="relative" /> · {source}
          </p>
        </div>
        <label htmlFor={`approve-role-${request.id}`} className="sr-only">
          Role for {request.email}
        </label>
        <select
          id={`approve-role-${request.id}`}
          name="role"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className={selectClass}
        >
          <option value="member">{ROLE_LABELS.member}</option>
          <option value="viewer">{ROLE_LABELS.viewer}</option>
        </select>
        <button
          type="submit"
          name="decision"
          value="approve"
          disabled={pending}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-medium text-accent-fg hover:bg-accent-hover"
        >
          {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Check className="size-3.5" aria-hidden="true" />}
          Approve
        </button>
        <button
          type="submit"
          name="decision"
          value="reject"
          disabled={pending}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs text-fg-muted transition-colors hover:bg-surface-2 hover:text-danger"
        >
          <X className="size-3.5" aria-hidden="true" />
          Decline
        </button>
      </form>
      <FormStatus state={state} className="mt-1" />
    </li>
  );
}

// Shows which invite each request came from, so a leaked link stands out.
function describeSource(request, invites, emails) {
  if (request.source === "rejoin") return "used to be a member and wants back in";
  const invite = invites.find((i) => i.id === request.inviteId);
  if (!invite) return "through an invite";
  const creator = emails[invite.createdBy] ?? "a former member";
  return `through ${creator}'s ${ROLE_LABELS[invite.role].toLowerCase()} invite (${invite.useCount}/${invite.maxUses} used)`;
}

export default function RequestsSection({ workspace, requests, invites, emails }) {
  return (
    <section aria-labelledby="requests-heading">
      <div className="flex items-baseline justify-between border-b border-line pb-3">
        <h2 id="requests-heading" className="text-sm font-medium">
          Join requests
        </h2>
        <span className="font-mono text-xs text-fg-subtle">{requests.length} waiting</span>
      </div>
      {requests.length === 0 ? (
        <p className="py-4 text-sm text-fg-muted">
          No one is waiting. People who open an invite that needs approval show up here.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {requests.map((r) => (
            <RequestRow
              key={r.id}
              workspaceId={workspace.id}
              request={r}
              source={describeSource(r, invites, emails)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
