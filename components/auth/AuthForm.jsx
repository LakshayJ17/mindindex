"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import { authenticate, signInWithGoogle } from "@/app/auth/actions";
import Captcha from "@/components/auth/Captcha";
import { buttonClass, cx } from "@/components/ui";
import { MIN_PASSWORD_LENGTH } from "@/lib/constants";

const COPY = {
  signin: {
    title: "Welcome back",
    body: "Sign in to your library and conversations.",
    submit: "Sign in",
  },
  signup: {
    title: "Create your account",
    body: "Upload your documents and start asking questions.",
    submit: "Create account",
  },
  reset: {
    title: "Reset your password",
    body: "Enter your email and we'll send you a link to choose a new one.",
    submit: "Send reset link",
  },
};

export function Field({ label, id, hint, action, children }) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {action}
      </div>
      <div className="relative mt-2">{children}</div>
      {hint && <p className="mt-1.5 text-xs text-fg-subtle">{hint}</p>}
    </div>
  );
}

export const inputClass =
  "h-11 w-full rounded-lg border border-line-strong bg-bg px-3 text-[15px] placeholder:text-fg-subtle/80 transition-colors hover:border-fg-subtle/50 focus:border-fg-subtle focus:outline-none focus-visible:outline-none";

export function PasswordInput({ id, name, autoComplete }) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <input
        id={id}
        name={name}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        required
        maxLength={72}
        className={cx(inputClass, "pr-11")}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-fg-subtle transition-colors hover:text-fg"
      >
        {visible ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
      </button>
    </>
  );
}

const NOTICES = {
  link: "That link didn't work here. Links only work in the browser you requested them from, and expire after an hour. If you were confirming your email, it's confirmed: sign in below.",
  google: "Google sign-in didn't finish. Try again, or use your email.",
  busy: "Too many attempts. Please wait a few minutes and try again.",
};

function GoogleLogo(props) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" {...props}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function GoogleSubmit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={buttonClass({ variant: "secondary", size: "lg", className: "w-full" })}
    >
      {pending ? (
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      ) : (
        <GoogleLogo className="size-[18px]" />
      )}
      Continue with Google
    </button>
  );
}

function GoogleSignIn({ next }) {
  return (
    <>
      <form action={signInWithGoogle}>
        <input type="hidden" name="next" value={next} />
        <GoogleSubmit />
      </form>
      <div className="my-6 flex items-center gap-3 text-xs text-fg-subtle">
        <span className="h-px flex-1 bg-line" />
        or use your email
        <span className="h-px flex-1 bg-line" />
      </div>
    </>
  );
}

function ModeForm({ mode, next, google, captchaSiteKey, onMode }) {
  const [state, formAction, pending] = useActionState(authenticate, {});
  const copy = COPY[mode];

  if (state.message) {
    return (
      <div className="animate-reveal">
        <span className="grid size-12 place-items-center rounded-2xl border border-line bg-surface">
          <MailCheck className="size-5 text-accent" aria-hidden="true" />
        </span>
        <h1 className="mt-6 font-serif text-4xl tracking-[-0.015em]">Check your email</h1>
        <p role="status" className="mt-3 text-[15px] leading-relaxed text-fg-muted">
          {state.message}
        </p>
        <button
          type="button"
          onClick={() => onMode("signin")}
          className={buttonClass({ variant: "secondary", className: "mt-8" })}
        >
          Back to sign in
        </button>
      </div>
    );
  }

  return (
    <div className="animate-reveal">
      <h1 className="font-serif text-4xl tracking-[-0.015em] sm:text-5xl">{copy.title}</h1>
      <p className="mt-3 text-[15px] text-fg-muted">{copy.body}</p>

      <div className="mt-8">
        {google && mode !== "reset" && <GoogleSignIn next={next} />}
        <form action={formAction} className="space-y-5">
          <input type="hidden" name="mode" value={mode} />
          <input type="hidden" name="next" value={next} />

          <Field label="Email" id="email">
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              autoFocus
              defaultValue={state.email ?? ""}
              placeholder="you@company.com"
              className={inputClass}
            />
          </Field>

          {mode !== "reset" && (
            <Field
              label="Password"
              id="password"
              hint={mode === "signup" ? `At least ${MIN_PASSWORD_LENGTH} characters.` : undefined}
              action={
                mode === "signin" && (
                  <button
                    type="button"
                    onClick={() => onMode("reset")}
                    className="text-xs text-fg-muted transition-colors hover:text-fg"
                  >
                    Forgot password?
                  </button>
                )
              }
            >
              <PasswordInput
                id="password"
                name="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
              />
            </Field>
          )}

          {captchaSiteKey && <Captcha siteKey={captchaSiteKey} resetKey={state} />}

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
                {copy.submit}
                <ArrowRight className="size-4" aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      </div>

      <p className="mt-8 text-sm text-fg-muted">
        {mode === "signin" && (
          <>
            New to MindIndex?{" "}
            <button type="button" onClick={() => onMode("signup")} className="font-medium text-fg hover:text-accent">
              Create an account
            </button>
          </>
        )}
        {mode === "signup" && (
          <>
            Already have an account?{" "}
            <button type="button" onClick={() => onMode("signin")} className="font-medium text-fg hover:text-accent">
              Sign in
            </button>
          </>
        )}
        {mode === "reset" && (
          <button type="button" onClick={() => onMode("signin")} className="font-medium text-fg hover:text-accent">
            Back to sign in
          </button>
        )}
      </p>
    </div>
  );
}

export default function AuthForm({ initialMode = "signin", next, error, google, captchaSiteKey }) {
  const [mode, setMode] = useState(initialMode);
  const forInvite = next === "/join" || next?.startsWith("/join/");
  return (
    <div className="w-full max-w-sm">
      {forInvite && !NOTICES[error] && (
        <p className="mb-8 rounded-lg border border-accent/30 bg-accent/[0.05] p-3 text-sm text-fg-muted">
          Sign in or create an account to accept your workspace invite.
        </p>
      )}
      {NOTICES[error] && (
        <p role="alert" className="mb-8 flex items-start gap-2 rounded-lg border border-danger/25 bg-danger/[0.06] p-3 text-sm text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {NOTICES[error]}
        </p>
      )}
      {/* Keyed by mode so switching forms also resets their state. */}
      <ModeForm
        key={mode}
        mode={mode}
        next={next}
        google={google}
        captchaSiteKey={captchaSiteKey}
        onMode={setMode}
      />
    </div>
  );
}
