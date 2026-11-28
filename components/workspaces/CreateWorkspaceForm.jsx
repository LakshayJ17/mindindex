"use client";

import { useActionState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { createWorkspace } from "@/lib/actions/workspaces";
import FormStatus, { fieldClass } from "@/components/workspaces/FormStatus";
import { buttonClass } from "@/components/ui";
import { WORKSPACE_NAME_MAX } from "@/lib/constants";

export default function CreateWorkspaceForm({ autoFocus = false }) {
  const [state, formAction, pending] = useActionState(createWorkspace, {});

  return (
    <form action={formAction} className="space-y-3">
      <label htmlFor="workspace-name" className="text-sm font-medium">
        Workspace name
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="workspace-name"
          name="name"
          required
          maxLength={WORKSPACE_NAME_MAX}
          autoFocus={autoFocus}
          defaultValue={state.name ?? ""}
          placeholder="e.g. Research team"
          autoComplete="off"
          className={fieldClass}
        />
        <button type="submit" disabled={pending} className={buttonClass({ className: "sm:w-40" })}>
          {pending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <>
              Create
              <ArrowRight className="size-4" aria-hidden="true" />
            </>
          )}
        </button>
      </div>
      <p className="text-xs text-fg-subtle">You&apos;ll be its owner. You can own up to 3 workspaces.</p>
      <FormStatus state={state} />
    </form>
  );
}
