"use client";

import { useActionState } from "react";
import Link from "next/link";
import { ArrowRight, Clock, Link2Off, Loader2, MailCheck, Users } from "lucide-react";
import { redeemInvite } from "@/lib/actions/workspaces";
import FormStatus from "@/components/workspaces/FormStatus";
import { buttonClass } from "@/components/ui";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/lib/constants";

function Shell({ icon: Icon, title, children }) {
  return (
    <div className="w-full max-w-md animate-reveal rounded-2xl border border-line bg-bg-raised p-6 sm:p-8">
      <span className="grid size-11 place-items-center rounded-2xl border border-line bg-surface">
        <Icon className="size-5 text-accent" aria-hidden="true" />
      </span>
      <h1 className="mt-5 font-serif text-3xl leading-tight tracking-[-0.01em]">{title}</h1>
      {children}
    </div>
  );
}

const ENDED = {
  revoked: "An admin revoked this invite.",
  expired: "This invite has expired.",
  used_up: "This invite has already been used as many times as allowed.",
  used: "You've already used this invite.",
};

export default function JoinCard({ token, invite }) {
  const [state, formAction, pending] = useActionState(redeemInvite, {});

  if (!invite) {
    return (
      <Shell icon={Link2Off} title="This invite link isn't valid">
        <p className="mt-3 text-sm text-fg-muted">
          Check that you copied the whole link, or ask the person who sent it for a new one.
        </p>
        <Link href="/workspaces" className={buttonClass({ variant: "secondary", className: "mt-6" })}>
          Go to your workspaces
        </Link>
      </Shell>
    );
  }

  if (invite.status === "member") {
    return (
      <Shell icon={Users} title={`You're already in ${invite.workspace_name}`}>
        <Link href={`/w/${invite.workspace_id}/chat`} className={buttonClass({ className: "mt-6" })}>
          Open workspace
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </Shell>
    );
  }

  if (invite.status === "pending" || state.status === "requested" || state.status === "pending") {
    return (
      <Shell icon={state.status === "requested" ? MailCheck : Clock} title="Waiting for approval">
        <p role="status" className="mt-3 text-sm leading-relaxed text-fg-muted">
          Your request to join <span className="text-fg">{invite.workspace_name}</span> has been sent.
          An admin needs to approve it. The workspace will show up in your list once they do.
        </p>
        <Link href="/workspaces" className={buttonClass({ variant: "secondary", className: "mt-6" })}>
          Go to your workspaces
        </Link>
      </Shell>
    );
  }

  if (ENDED[invite.status]) {
    return (
      <Shell icon={Link2Off} title="This invite no longer works">
        <p className="mt-3 text-sm text-fg-muted">
          {ENDED[invite.status]} Ask an admin of the workspace for a new link.
        </p>
        <Link href="/workspaces" className={buttonClass({ variant: "secondary", className: "mt-6" })}>
          Go to your workspaces
        </Link>
      </Shell>
    );
  }

  return (
    <Shell icon={Users} title={`Join ${invite.workspace_name}`}>
      <p className="mt-3 text-sm leading-relaxed text-fg-muted">
        You&apos;ve been invited as a <span className="text-fg">{ROLE_LABELS[invite.role].toLowerCase()}</span>:{" "}
        {ROLE_DESCRIPTIONS[invite.role].toLowerCase()}.
        {invite.requires_approval
          ? " An admin will review your request before you get access."
          : " You'll get access straight away."}
      </p>
      <p className="mt-3 text-xs text-fg-subtle">
        {invite.invited_by ? (
          <>
            Invite created by <span className="text-fg-muted">{invite.invited_by}</span>. Only accept if
            you know them.{" "}
          </>
        ) : null}
        People in this workspace will see your email address.
      </p>
      <form action={formAction} className="mt-6 space-y-3">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="workspaceId" value={invite.workspace_id} />
        <button type="submit" disabled={pending} className={buttonClass({ size: "lg", className: "w-full" })}>
          {pending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <>
              {invite.requires_approval ? "Request to join" : "Join workspace"}
              <ArrowRight className="size-4" aria-hidden="true" />
            </>
          )}
        </button>
        <FormStatus state={state} />
      </form>
    </Shell>
  );
}
