import { AlertCircle, Check } from "lucide-react";
import { cx } from "@/components/ui";

/** Shows an action's `{ error }` or `{ message }` result. */
export default function FormStatus({ state, className }) {
  if (state?.error) {
    return (
      <p role="alert" className={cx("flex items-start gap-1.5 text-sm text-danger", className)}>
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {state.error}
      </p>
    );
  }
  if (state?.message) {
    return (
      <p role="status" className={cx("flex items-center gap-1.5 text-sm text-fg-muted", className)}>
        <Check className="size-4 shrink-0 text-accent" aria-hidden="true" />
        {state.message}
      </p>
    );
  }
  return null;
}

export const fieldClass =
  "h-10 w-full rounded-lg border border-line-strong bg-bg px-3 text-sm placeholder:text-fg-subtle/80 transition-colors hover:border-fg-subtle/50 focus:border-fg-subtle focus:outline-none";

export const selectClass =
  "h-9 rounded-lg border border-line-strong bg-bg px-2.5 text-sm transition-colors hover:border-fg-subtle/50 focus:border-fg-subtle focus:outline-none disabled:opacity-50";
