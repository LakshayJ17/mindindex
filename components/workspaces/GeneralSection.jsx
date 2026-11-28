"use client";

import { useActionState, useState } from "react";
import { Loader2, LogOut } from "lucide-react";
import { leaveWorkspace, renameWorkspace } from "@/lib/actions/workspaces";
import FormStatus, { fieldClass, selectClass } from "@/components/workspaces/FormStatus";
import { buttonClass, cx } from "@/components/ui";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, WORKSPACE_NAME_MAX, roleAtLeast } from "@/lib/constants";

const ARTICLES = { owner: "the", admin: "an", member: "a", viewer: "a" };

// Admins first: the most likely next owners.
function successors(members, myId) {
  const order = { admin: 0, member: 1, viewer: 2 };
  return members
    .filter((m) => m.userId !== myId && m.role !== "owner")
    .sort((a, b) => order[a.role] - order[b.role] || a.email.localeCompare(b.email));
}

export default function GeneralSection({ workspace, members = [], myId }) {
  const [renameState, renameAction, renaming] = useActionState(renameWorkspace, {});
  const [leaveState, leaveAction, leaving] = useActionState(leaveWorkspace, {});
  const [confirmLeave, setConfirmLeave] = useState(false);
  const isAdmin = roleAtLeast(workspace.role, "admin");
  const candidates = workspace.role === "owner" ? successors(members, myId) : [];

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

      <div className="flex flex-wrap items-center gap-3">
        {confirmLeave ? (
          <form action={leaveAction} className="w-full space-y-3 rounded-xl border border-line p-4">
            <input type="hidden" name="workspaceId" value={workspace.id} />
            {workspace.role === "owner" ? (
              candidates.length > 0 ? (
                <>
                  <label htmlFor="new-owner" className="block text-sm">
                    Before you leave, choose who takes over as owner.
                  </label>
                  <select id="new-owner" name="newOwner" required defaultValue={candidates[0].userId} className={cx(selectClass, "w-full sm:w-80")}>
                    {candidates.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.email} ({ROLE_LABELS[m.role].toLowerCase()})
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-fg-subtle">
                    They become the owner straight away. You lose access and your chat history here is
                    deleted. Or{" "}
                    <a href="#danger" className="text-fg-muted underline underline-offset-2 hover:text-fg">
                      delete the workspace
                    </a>{" "}
                    instead.
                  </p>
                </>
              ) : (
                <p className="text-sm text-fg-muted">
                  You&apos;re the only person here, so there&apos;s no one to hand over to.{" "}
                  <a href="#danger" className="text-fg underline underline-offset-2">
                    Delete the workspace
                  </a>{" "}
                  instead, or invite someone first.
                </p>
              )
            ) : (
              <p className="text-sm text-fg-muted">
                Leave {workspace.name}? Your chat history here is deleted. You&apos;ll still see the
                workspace in your list and can ask an admin to let you back in.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {(workspace.role !== "owner" || candidates.length > 0) && (
                <button
                  type="submit"
                  disabled={leaving}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-danger/15 px-3 text-xs font-medium text-danger transition-colors hover:bg-danger/25"
                >
                  {leaving && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                  {workspace.role === "owner" ? "Hand over and leave" : "Leave workspace"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmLeave(false)}
                className="h-8 rounded-md px-2.5 text-xs text-fg-muted hover:text-fg"
              >
                Cancel
              </button>
            </div>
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
    </section>
  );
}
