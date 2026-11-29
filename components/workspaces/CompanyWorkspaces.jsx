"use client";

import { useActionState } from "react";
import { Loader2, LogIn } from "lucide-react";
import { joinByDomain } from "@/lib/actions/workspaces";
import FormStatus from "@/components/workspaces/FormStatus";
import { buttonClass } from "@/components/ui";
import { ROLE_LABELS } from "@/lib/constants";

function Workspace({ workspace }) {
  const [state, formAction, pending] = useActionState(joinByDomain, {});

  return (
    <li className="flex flex-col gap-4 rounded-2xl border border-line bg-bg-raised p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 font-semibold uppercase text-fg-muted">
          {workspace.name.trim()[0]}
        </span>
        <div className="min-w-0">
          <p className="truncate font-medium" title={workspace.name}>
            {workspace.name}
          </p>
          <p className="mt-0.5 text-xs text-fg-subtle">
            {workspace.memberCount} {workspace.memberCount === 1 ? "person" : "people"} · you join as{" "}
            {ROLE_LABELS[workspace.role].toLowerCase()}
          </p>
          {workspace.ownerEmail && (
            <p className="truncate text-xs text-fg-subtle" title={workspace.ownerEmail}>
              Owner: {workspace.ownerEmail}
            </p>
          )}
        </div>
      </div>
      <form action={formAction}>
        <input type="hidden" name="workspaceId" value={workspace.id} />
        <button type="submit" disabled={pending} className={buttonClass({ size: "sm" })}>
          {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <LogIn className="size-3.5" aria-hidden="true" />}
          Join
        </button>
      </form>
      <FormStatus state={state} />
    </li>
  );
}

export default function CompanyWorkspaces({ domain, workspaces }) {
  if (workspaces.length === 0) return null;

  return (
    <section aria-labelledby="company-heading" className="mt-12">
      <h2 id="company-heading" className="text-sm font-medium">
        Open to @{domain}
      </h2>
      <p className="mt-1 text-xs text-fg-subtle">
        These workspaces let anyone with your verified company email join, no invite needed.
      </p>
      <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {workspaces.map((w) => (
          <Workspace key={w.id} workspace={w} />
        ))}
      </ul>
    </section>
  );
}
