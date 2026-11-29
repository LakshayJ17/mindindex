"use client";

import { useActionState } from "react";
import { Clock, DoorOpen, Loader2, RotateCcw, UserX, X } from "lucide-react";
import LocalTime from "@/components/LocalTime";
import { cancelJoinRequest, requestRejoin } from "@/lib/actions/workspaces";
import FormStatus from "@/components/workspaces/FormStatus";
import { buttonClass } from "@/components/ui";

function Status({ departure }) {
  const [rejoinState, rejoinAction, sending] = useActionState(requestRejoin, {});
  const [cancelState, cancelAction, cancelling] = useActionState(cancelJoinRequest, {});

  if (departure.reason === "removed") {
    return (
      <p className="text-xs text-fg-subtle">To come back, ask an admin for a new invite link.</p>
    );
  }

  if (departure.requestStatus === "pending") {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex items-start gap-1.5 text-xs text-accent">
          <Clock className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          <span>
            Request sent <LocalTime iso={departure.requestUpdatedAt} format="relative" /> · waiting for an admin
          </span>
        </span>
        <form action={cancelAction}>
          <input type="hidden" name="requestId" value={departure.requestId} />
          <button
            type="submit"
            disabled={cancelling}
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            {cancelling ? <Loader2 className="size-3 animate-spin" aria-hidden="true" /> : <X className="size-3" aria-hidden="true" />}
            Cancel
          </button>
        </form>
        <FormStatus state={cancelState} className="w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {departure.requestStatus === "rejected" && (
        <p className="text-xs text-fg-subtle">
          An admin declined your request <LocalTime iso={departure.requestUpdatedAt} format="relative" />.
        </p>
      )}
      <form action={rejoinAction}>
        <input type="hidden" name="workspaceId" value={departure.workspaceId} />
        <button type="submit" disabled={sending} className={buttonClass({ variant: "secondary", size: "sm" })}>
          {sending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <RotateCcw className="size-3.5" aria-hidden="true" />}
          Request to rejoin
        </button>
      </form>
      <FormStatus state={rejoinState} />
    </div>
  );
}

export default function FormerWorkspaces({ departures }) {
  if (departures.length === 0) return null;

  return (
    <section aria-labelledby="former-heading" className="mt-12">
      <h2 id="former-heading" className="text-sm font-medium">
        Workspaces you left
      </h2>
      <p className="mt-1 text-xs text-fg-subtle">
        An owner or admin has to approve before you get access again.
      </p>
      <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {departures.map((d) => {
          const Icon = d.reason === "removed" ? UserX : DoorOpen;
          return (
            <li key={d.workspaceId} className="flex flex-col gap-3 rounded-2xl border border-dashed border-line p-5">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface font-semibold uppercase text-fg-subtle">
                  {d.workspaceName.trim()[0]}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-medium text-fg-muted" title={d.workspaceName}>
                    {d.workspaceName}
                  </p>
                  <p className="mt-0.5 flex items-start gap-1 text-xs text-fg-subtle">
                    <Icon className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {d.reason === "removed" ? "Removed" : "You left"} on <LocalTime iso={d.leftAt} />
                    </span>
                  </p>
                </div>
              </div>
              <Status departure={d} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
