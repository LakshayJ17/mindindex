"use client";

import { useActionState } from "react";
import { AlertCircle, ArrowRight, Loader2 } from "lucide-react";
import { updatePassword } from "@/app/auth/actions";
import { Field, PasswordInput } from "@/components/auth/AuthForm";
import { buttonClass } from "@/components/ui";
import { MIN_PASSWORD_LENGTH } from "@/lib/constants";

export default function ResetPasswordForm({ email }) {
  const [state, formAction, pending] = useActionState(updatePassword, {});

  return (
    <div className="w-full max-w-sm animate-reveal">
      <h1 className="font-serif text-4xl tracking-[-0.015em] sm:text-5xl">Choose a new password</h1>
      <p className="mt-3 text-[15px] text-fg-muted">
        For <span className="text-fg">{email}</span>
      </p>

      <form action={formAction} className="mt-8 space-y-5">
        <Field label="New password" id="password" hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}>
          <PasswordInput id="password" name="password" autoComplete="new-password" />
        </Field>
        <Field label="Confirm password" id="confirm">
          <PasswordInput id="confirm" name="confirm" autoComplete="new-password" />
        </Field>

        {state.error && (
          <p role="alert" className="flex items-start gap-1.5 text-sm text-danger">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {state.error}
          </p>
        )}

        <button type="submit" disabled={pending} className={buttonClass({ size: "lg", className: "w-full" })}>
          {pending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <>
              Update password
              <ArrowRight className="size-4" aria-hidden="true" />
            </>
          )}
        </button>
      </form>
    </div>
  );
}
