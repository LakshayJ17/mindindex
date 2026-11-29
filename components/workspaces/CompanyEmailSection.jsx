"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { setJoinDomain } from "@/lib/actions/workspaces";
import FormStatus, { selectClass } from "@/components/workspaces/FormStatus";
import { buttonClass } from "@/components/ui";
import { ROLE_LABELS, emailDomain, isPublicEmailDomain } from "@/lib/constants";

const role = (value) => ROLE_LABELS[value].toLowerCase();

function RoleSelect({ defaultValue }) {
  return (
    <label className="flex items-center gap-2 text-xs text-fg-muted">
      Joins as
      <select name="role" defaultValue={defaultValue} className={selectClass}>
        <option value="member">Member: can upload</option>
        <option value="viewer">Viewer: ask only</option>
      </select>
    </label>
  );
}

function OwnerControls({ workspaceId, setting, myDomain }) {
  const [state, formAction, pending] = useActionState(setJoinDomain, {});
  const on = Boolean(setting.domain);
  const usable = myDomain && !isPublicEmailDomain(myDomain);
  const spinner = pending && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />;

  let body;
  if (on && setting.domain !== myDomain) {
    // Set up by an earlier owner. Turning it on again would switch to the
    // current owner's domain, so only offer to turn it off.
    body = (
      <>
        <p className="text-sm text-fg-muted">
          A previous owner let anyone with a verified <span className="text-fg">@{setting.domain}</span>{" "}
          email join as {role(setting.role)}. You can turn this off.
        </p>
        <button type="submit" name="enabled" value="off" disabled={pending} className={buttonClass({ variant: "secondary", size: "sm" })}>
          {spinner}
          Turn off
        </button>
      </>
    );
  } else if (!usable) {
    body = (
      <p className="text-sm text-fg-muted">
        {myDomain ? (
          <>
            You&apos;re signed in with a {myDomain} address, which anyone can get.
          </>
        ) : (
          <>Your account has no email address.</>
        )}{" "}
        To let colleagues join without an invite, the owner needs to sign in with a company email.
      </p>
    );
  } else {
    body = (
      <>
        <p className="text-sm text-fg-muted">
          {on ? (
            <>
              On. Anyone with a verified <span className="text-fg">@{myDomain}</span> email sees this
              workspace on their Workspaces page and can join as {role(setting.role)}, without an invite.
            </>
          ) : (
            <>
              Let anyone with a verified <span className="text-fg">@{myDomain}</span> email join without an
              invite.
            </>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <RoleSelect defaultValue={setting.role} />
          <button type="submit" name="enabled" value="on" disabled={pending} className={buttonClass({ variant: on ? "secondary" : "primary", size: "sm" })}>
            {spinner}
            {on ? "Save" : "Turn on"}
          </button>
          {on && (
            <button
              type="submit"
              name="enabled"
              value="off"
              disabled={pending}
              className="inline-flex h-8 items-center rounded-md px-2.5 text-xs text-fg-muted transition-colors hover:bg-surface-2 hover:text-danger"
            >
              Turn off
            </button>
          )}
        </div>
        <p className="text-xs text-fg-subtle">
          Only your own email&apos;s domain can be used. People who left, were removed or were declined
          still need an admin to let them in.
        </p>
      </>
    );
  }

  return (
    <form action={formAction} className="space-y-3 py-4">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      {body}
      <FormStatus state={state} />
    </form>
  );
}

export default function CompanyEmailSection({ workspace, setting, myEmail }) {
  const on = Boolean(setting.domain);

  return (
    <section aria-labelledby="company-email-heading">
      <div className="flex items-baseline justify-between gap-3 border-b border-line pb-3">
        <h2 id="company-email-heading" className="text-sm font-medium">
          Join with company email
        </h2>
        <span className="text-xs text-fg-subtle">{on ? `On · @${setting.domain}` : "Off"}</span>
      </div>
      {workspace.role === "owner" ? (
        <OwnerControls workspaceId={workspace.id} setting={setting} myDomain={emailDomain(myEmail)} />
      ) : (
        <p className="py-4 text-sm text-fg-muted">
          {on ? (
            <>
              Anyone with a verified <span className="text-fg">@{setting.domain}</span> email can join as{" "}
              {role(setting.role)} without an invite.{" "}
            </>
          ) : (
            <>Off. People need an invite to join. </>
          )}
          Only the owner can change this.
        </p>
      )}
    </section>
  );
}
