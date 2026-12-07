"use client";

import { useActionState, useState } from "react";
import { Check, Copy, Download, Loader2, Plus, QrCode } from "lucide-react";
import { createInvite, revokeInvite } from "@/lib/actions/workspaces";
import FormStatus, { selectClass } from "@/components/workspaces/FormStatus";
import { buttonClass, cx } from "@/components/ui";
import { INVITE_DAYS, INVITE_USES, ROLE_LABELS } from "@/lib/constants";
import LocalTime from "@/components/LocalTime";

function CopyButton({ value }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <button type="button" onClick={copy} className={buttonClass({ variant: "secondary", size: "sm" })}>
      {copied ? <Check className="size-3.5 text-accent" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}

function NewInvite({ invite }) {
  return (
    <div role="status" className="animate-reveal rounded-2xl border border-accent/30 bg-accent/[0.04] p-4 sm:p-5">
      <div className="flex flex-col gap-5 sm:flex-row">
        {/* White background and quiet zone so phone cameras can read it. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- a generated data URL; nothing to optimize */}
        <img
          src={invite.qr}
          alt="QR code for the invite link"
          width={160}
          height={160}
          className="size-40 shrink-0 rounded-xl bg-white p-1"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Invite ready</p>
          <p className="mt-1 text-xs leading-relaxed text-fg-muted">
            Joins as {ROLE_LABELS[invite.role].toLowerCase()} · works for {invite.days}{" "}
            {invite.days === 1 ? "day" : "days"} · up to {invite.maxUses}{" "}
            {invite.maxUses === 1 ? "person" : "people"}
            {invite.requiresApproval ? " · an admin approves each request" : " · joins without approval"}
          </p>
          <label htmlFor="invite-link" className="sr-only">
            Invite link
          </label>
          <input
            id="invite-link"
            readOnly
            value={invite.link}
            onFocus={(e) => e.target.select()}
            className="mt-3 h-9 w-full rounded-lg border border-line-strong bg-bg px-2.5 font-mono text-xs text-fg-muted"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <CopyButton value={invite.link} />
            <a
              href={invite.qr}
              download="mindindex-invite-qr.svg"
              className={buttonClass({ variant: "ghost", size: "sm" })}
            >
              <Download className="size-3.5" aria-hidden="true" />
              Download QR
            </a>
          </div>
          <p className="mt-3 text-xs text-fg-subtle">
            Copy it now. Only a fingerprint of the link is stored, so it can&apos;t be shown again.
            Anyone with the link can ask to join, so share it privately.
          </p>
        </div>
      </div>
    </div>
  );
}

function CreateInvite({ workspaceId }) {
  const [state, formAction, pending] = useActionState(createInvite, {});

  return (
    <div className="space-y-4">
      <form action={formAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <label className="space-y-1.5 text-xs text-fg-muted">
          <span className="block">Joins as</span>
          <select name="role" defaultValue="member" className={cx(selectClass, "w-full")}>
            <option value="member">Member: can upload</option>
            <option value="viewer">Viewer: ask only</option>
          </select>
        </label>
        <label className="space-y-1.5 text-xs text-fg-muted">
          <span className="block">Expires after</span>
          <select name="days" defaultValue="7" className={cx(selectClass, "w-full")}>
            {INVITE_DAYS.map((d) => (
              <option key={d} value={d}>
                {d} {d === 1 ? "day" : "days"}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-xs text-fg-muted">
          <span className="block">Can be used by</span>
          <select name="maxUses" defaultValue="5" className={cx(selectClass, "w-full")}>
            {INVITE_USES.map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? "person" : "people"}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-xs text-fg-muted">
          <span className="block">Approval</span>
          <select name="approval" defaultValue="on" className={cx(selectClass, "w-full")}>
            <option value="on">Admin approves each person</option>
            <option value="off">Join straight away</option>
          </select>
        </label>
        <div className="sm:col-span-2 lg:col-span-4">
          <button type="submit" disabled={pending} className={buttonClass({ size: "sm" })}>
            {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <QrCode className="size-3.5" aria-hidden="true" />}
            Create invite link
          </button>
        </div>
      </form>
      <FormStatus state={state} />
      {state.invite && <NewInvite key={state.invite.link} invite={state.invite} />}
    </div>
  );
}

function InviteRow({ workspaceId, invite, creator }) {
  const [state, formAction, pending] = useActionState(revokeInvite, {});

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <p className="text-sm">
            {ROLE_LABELS[invite.role]} invite{" "}
            <span className="font-mono text-xs text-fg-subtle">
              {invite.useCount}/{invite.maxUses} used
            </span>
          </p>
          <p className="text-xs text-fg-subtle">
            <InviteStatus invite={invite} /> · {invite.requiresApproval ? "needs approval" : "no approval"} · by {creator}
          </p>
        </div>
        {invite.active && (
          <form action={formAction}>
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <input type="hidden" name="inviteId" value={invite.id} />
            <button
              type="submit"
              disabled={pending}
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs text-fg-muted transition-colors hover:bg-surface-2 hover:text-danger"
            >
              {pending && <Loader2 className="size-3 animate-spin" aria-hidden="true" />}
              Revoke
            </button>
          </form>
        )}
      </div>
      <FormStatus state={state} className="mt-1" />
    </li>
  );
}

export default function InvitesSection({ workspace, invites, emails }) {
  const [showForm, setShowForm] = useState(false);
  const active = invites.filter((i) => i.active);
  const recent = invites.filter((i) => !i.active).slice(0, 5);

  return (
    <section aria-labelledby="invites-heading">
      <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
        <h2 id="invites-heading" className="text-sm font-medium">
          Invite links
        </h2>
        {!showForm && (
          <button type="button" onClick={() => setShowForm(true)} className={buttonClass({ variant: "secondary", size: "sm" })}>
            <Plus className="size-3.5" aria-hidden="true" />
            New invite
          </button>
        )}
      </div>
      {showForm && (
        <div className="py-4">
          <CreateInvite workspaceId={workspace.id} />
        </div>
      )}
      {active.length === 0 && recent.length === 0 ? (
        <p className="py-4 text-sm text-fg-muted">No invites yet. Create one to bring your team in.</p>
      ) : (
        <ul className="divide-y divide-line">
          {[...active, ...recent].map((invite) => (
            <InviteRow
              key={invite.id}
              workspaceId={workspace.id}
              invite={invite}
              creator={emails[invite.createdBy] ?? "a former member"}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function InviteStatus({ invite }) {
  if (invite.revoked) return "Revoked";
  if (invite.useCount >= invite.maxUses) return "Used up";
  if (!invite.active) return "Expired";
  return (
    <>
      Expires <LocalTime iso={invite.expiresAt} format="relative" />
    </>
  );
}
