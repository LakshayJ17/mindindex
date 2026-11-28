"use client";

import { useActionState, useState } from "react";
import { Crown, Loader2, UserMinus } from "lucide-react";
import { changeRole, removeMember, transferOwnership } from "@/lib/actions/workspaces";
import FormStatus, { selectClass } from "@/components/workspaces/FormStatus";
import { cx } from "@/components/ui";
import { ROLE_LABELS } from "@/lib/constants";
import { formatDate } from "@/lib/format";

// Mirrors the rules in set_member_role and remove_member, which enforce them.
function permissions(myRole, myId, member) {
  if (member.userId === myId || member.role === "owner") return { roles: [], remove: false, transfer: false };
  if (myRole === "owner") {
    return { roles: ["admin", "member", "viewer"], remove: true, transfer: true };
  }
  if (myRole === "admin" && (member.role === "member" || member.role === "viewer")) {
    return { roles: ["member", "viewer"], remove: true, transfer: false };
  }
  return { roles: [], remove: false, transfer: false };
}

function MemberRow({ workspaceId, myRole, myId, member }) {
  const [roleState, roleAction, savingRole] = useActionState(changeRole, {});
  const [removeState, removeAction, removing] = useActionState(removeMember, {});
  const [transferState, transferAction, transferring] = useActionState(transferOwnership, {});
  const [confirm, setConfirm] = useState(null);
  const [role, setRole] = useState(member.role);
  const allowed = permissions(myRole, myId, member);
  const isMe = member.userId === myId;

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-full border border-line-strong bg-surface-2 text-xs font-medium uppercase">
          {member.email?.[0] ?? "?"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm" title={member.email}>
            {member.email || "Unknown"} {isMe && <span className="text-fg-subtle">(you)</span>}
          </p>
          <p className="text-xs text-fg-subtle">
            Joined{" "}
            <time dateTime={member.joinedAt} suppressHydrationWarning>
              {formatDate(member.joinedAt)}
            </time>
          </p>
        </div>

        {allowed.roles.length > 0 ? (
          <form action={roleAction} className="flex items-center gap-1.5">
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <input type="hidden" name="userId" value={member.userId} />
            <label htmlFor={`role-${member.userId}`} className="sr-only">
              Role for {member.email}
            </label>
            <select
              id={`role-${member.userId}`}
              name="role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className={selectClass}
            >
              {/* An admin managed by the owner keeps "admin" selectable. */}
              {[...new Set([...allowed.roles, member.role])].map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            {role !== member.role && (
              <button
                type="submit"
                disabled={savingRole}
                className="inline-flex h-9 items-center rounded-lg bg-accent px-3 text-xs font-medium text-accent-fg hover:bg-accent-hover"
              >
                {savingRole ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : "Save"}
              </button>
            )}
          </form>
        ) : (
          <span
            className={cx(
              "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs",
              member.role === "owner" ? "border-accent/40 text-accent" : "border-line text-fg-muted"
            )}
          >
            {member.role === "owner" && <Crown className="size-3" aria-hidden="true" />}
            {ROLE_LABELS[member.role]}
          </span>
        )}

        {(allowed.remove || allowed.transfer) && !confirm && (
          <div className="flex items-center gap-1">
            {allowed.transfer && (
              <button
                type="button"
                onClick={() => setConfirm("transfer")}
                aria-label={`Make ${member.email} the owner`}
                title="Make owner"
                className="grid size-8 place-items-center rounded-md text-fg-subtle transition-colors hover:bg-surface-2 hover:text-accent"
              >
                <Crown className="size-3.5" aria-hidden="true" />
              </button>
            )}
            {allowed.remove && (
              <button
                type="button"
                onClick={() => setConfirm("remove")}
                aria-label={`Remove ${member.email}`}
                title="Remove"
                className="grid size-8 place-items-center rounded-md text-fg-subtle transition-colors hover:bg-surface-2 hover:text-danger"
              >
                <UserMinus className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      {confirm === "remove" && (
        <form action={removeAction} className="mt-2 flex flex-wrap items-center gap-2 pl-11">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <input type="hidden" name="userId" value={member.userId} />
          <span className="text-xs text-fg-muted">
            Remove {member.email}? They lose access now. Documents they uploaded stay.
          </span>
          <button
            type="submit"
            disabled={removing}
            className="inline-flex h-7 items-center gap-1.5 rounded-md bg-danger/15 px-2.5 text-xs font-medium text-danger hover:bg-danger/25"
          >
            {removing && <Loader2 className="size-3 animate-spin" aria-hidden="true" />}
            Remove
          </button>
          <button type="button" onClick={() => setConfirm(null)} className="h-7 px-2 text-xs text-fg-muted hover:text-fg">
            Cancel
          </button>
        </form>
      )}
      {confirm === "transfer" && (
        <form action={transferAction} className="mt-2 flex flex-wrap items-center gap-2 pl-11">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <input type="hidden" name="userId" value={member.userId} />
          <span className="text-xs text-fg-muted">
            Make {member.email} the owner? You become an admin and can&apos;t undo this yourself.
          </span>
          <button
            type="submit"
            disabled={transferring}
            className="inline-flex h-7 items-center gap-1.5 rounded-md bg-accent px-2.5 text-xs font-medium text-accent-fg hover:bg-accent-hover"
          >
            {transferring && <Loader2 className="size-3 animate-spin" aria-hidden="true" />}
            Transfer ownership
          </button>
          <button type="button" onClick={() => setConfirm(null)} className="h-7 px-2 text-xs text-fg-muted hover:text-fg">
            Cancel
          </button>
        </form>
      )}
      <div className="pl-11">
        <FormStatus state={roleState} className="mt-1" />
        <FormStatus state={removeState} className="mt-1" />
        <FormStatus state={transferState} className="mt-1" />
      </div>
    </li>
  );
}

export default function MembersSection({ workspace, myId, members }) {
  return (
    <section aria-labelledby="members-heading">
      <div className="flex items-baseline justify-between border-b border-line pb-3">
        <h2 id="members-heading" className="text-sm font-medium">
          People
        </h2>
        <span className="font-mono text-xs text-fg-subtle">{members.length} / 50</span>
      </div>
      <ul className="divide-y divide-line">
        {members.map((m) => (
          <MemberRow
            key={`${m.userId}:${m.role}`}
            workspaceId={workspace.id}
            myRole={workspace.role}
            myId={myId}
            member={m}
          />
        ))}
      </ul>
    </section>
  );
}
