"use client";

import { useActionState, useState } from "react";
import { Loader2, LogOut } from "lucide-react";
import { leaveWorkspace, renameWorkspace } from "@/lib/actions/workspaces";
import FormStatus, { fieldClass } from "@/components/workspaces/FormStatus";
import { buttonClass } from "@/components/ui";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, WORKSPACE_NAME_MAX, roleAtLeast } from "@/lib/constants";

const ARTICLES = { owner: "the", admin: "an", member: "a", viewer: "a" };

export default function GeneralSection({ workspace }) {
  const [renameState, renameAction, renaming] = useActionState(renameWorkspace, {});
  const [leaveState, leaveAction, leaving] = useActionState(leaveWorkspace, {});
  const [confirmLeave, setConfirmLeave] = useState(false);
  const isAdmin = roleAtLeast(workspace.role, "admin");

  return (
    <section aria-labelledby="general-heading" className="space-y-6">
      <h2 id="general-heading" className="sr-only">
        General
      </h2>
      <div className="rounded-xl border border-line bg-surface px-4 py-3 text-sm">
        You&apos;re {ARTICLES[workspace.role]}{" "}
        <span className="font-medium">{ROLE_LABELS[workspace.role].toLowerCase()}</span>.{" "}
        <span className="text-fg-muted">{ROLE_DESCRIPTIONS[workspace.role]}.</span>
      </div>

      {isAdmin && (
        <form action={renameAction} className="space-y-2">
          <input type="hidden" name="workspaceId" value={workspace.id} />
          <label htmlFor="rename" className="text-sm font-medium">
            Workspace name
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="rename"
              name="name"
              required
              maxLength={WORKSPACE_NAME_MAX}
              defaultValue={workspace.name}
              autoComplete="off"
              className={fieldClass}
            />
            <button
              type="submit"
              disabled={renaming}
              className={buttonClass({ variant: "secondary", className: "sm:w-28" })}
            >
              {renaming ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : "Save"}
            </button>
          </div>
          <FormStatus state={renameState} />
        </form>
      )}

      {workspace.role !== "owner" && (
        <div className="flex flex-wrap items-center gap-3">
          {confirmLeave ? (
            <form action={leaveAction} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="workspaceId" value={workspace.id} />
              <span className="text-sm text-fg-muted">
                Leave {workspace.name}? Your chat history here is deleted.
              </span>
              <button
                type="submit"
                disabled={leaving}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-danger/15 px-3 text-xs font-medium text-danger transition-colors hover:bg-danger/25"
              >
                {leaving && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                Leave workspace
              </button>
              <button
                type="button"
                onClick={() => setConfirmLeave(false)}
                className="h-8 rounded-md px-2.5 text-xs text-fg-muted hover:text-fg"
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmLeave(true)}
              className={buttonClass({ variant: "ghost", size: "sm" })}
            >
              <LogOut className="size-3.5" aria-hidden="true" />
              Leave workspace
            </button>
          )}
          <FormStatus state={leaveState} className="w-full" />
        </div>
      )}
    </section>
  );
}
