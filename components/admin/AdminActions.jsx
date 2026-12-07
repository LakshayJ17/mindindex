"use client";

import { useActionState, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { buttonClass } from "@/components/ui";
import FormStatus, { fieldClass } from "@/components/workspaces/FormStatus";

/** One button that runs a server action, with hidden fields and its result underneath. */
export function ActionButton({ action, fields = {}, label, icon: Icon, confirm, variant = "secondary" }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className="space-y-1.5"
    >
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <button type="submit" disabled={pending} className={buttonClass({ variant, size: "sm" })}>
        {pending ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : (
          Icon && <Icon className="size-3.5" aria-hidden="true" />
        )}
        {label}
      </button>
      <FormStatus state={state} className="text-xs" />
    </form>
  );
}

/** Destructive action that needs the exact name or email typed first. */
export function TypedDelete({ action, fields, expected, label, description }) {
  const [state, formAction, pending] = useActionState(action, {});
  const [typed, setTyped] = useState("");
  const id = `confirm-${Object.values(fields).join("-")}`;
  return (
    <form action={formAction} className="space-y-2 rounded-xl border border-danger/25 p-4">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <p className="text-sm font-medium text-danger">{label}</p>
      {description && <p className="text-xs text-fg-muted">{description}</p>}
      <label htmlFor={id} className="block text-xs text-fg-muted">
        Type <span className="font-mono text-fg">{expected}</span> to confirm
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id={id}
          name="confirm"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          className={fieldClass}
        />
        <button
          type="submit"
          disabled={pending || typed !== expected}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-danger px-4 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Trash2 className="size-4" aria-hidden="true" />}
          Delete
        </button>
      </div>
      <FormStatus state={state} />
    </form>
  );
}
