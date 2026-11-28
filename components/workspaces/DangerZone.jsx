"use client";

import { useActionState, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { deleteWorkspace } from "@/lib/actions/workspaces";
import FormStatus, { fieldClass } from "@/components/workspaces/FormStatus";

export default function DangerZone({ workspace }) {
  const [state, formAction, pending] = useActionState(deleteWorkspace, {});
  const [typed, setTyped] = useState("");

  return (
    <section id="danger" aria-labelledby="danger-heading" className="scroll-mt-24 rounded-2xl border border-danger/25 p-5">
      <h2 id="danger-heading" className="text-sm font-medium text-danger">
        Delete workspace
      </h2>
      <p className="mt-1 text-sm text-fg-muted">
        Permanently deletes every document, passage, conversation, invite and activity entry in{" "}
        <span className="text-fg">{workspace.name}</span>, and removes everyone from it. This can&apos;t
        be undone.
      </p>
      <form action={formAction} className="mt-4 space-y-2">
        <input type="hidden" name="workspaceId" value={workspace.id} />
        <label htmlFor="confirm-delete" className="text-xs text-fg-muted">
          Type <span className="font-mono text-fg">{workspace.name}</span> to confirm
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="confirm-delete"
            name="confirm"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            className={fieldClass}
          />
          <button
            type="submit"
            disabled={pending || typed !== workspace.name}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-danger px-4 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Trash2 className="size-4" aria-hidden="true" />}
            Delete workspace
          </button>
        </div>
        <FormStatus state={state} />
      </form>
    </section>
  );
}
