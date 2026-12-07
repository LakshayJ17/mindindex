import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Ban, MailCheck, RotateCcw, ShieldCheck } from "lucide-react";
import { confirmEmail, deleteUser, resetAiLimit, setBanned } from "@/lib/actions/admin";
import { getUserDetail } from "@/lib/admin";
import { ROLE_LABELS } from "@/lib/constants";
import { getSession } from "@/lib/supabase/server";
import LocalTime from "@/components/LocalTime";
import { ActionButton, TypedDelete } from "@/components/admin/AdminActions";
import { AdminError, Badge, Empty, Panel, Stat, compact, number } from "@/components/admin/parts";

export const metadata = { title: "User · Admin" };

export default async function AdminUser({ params }) {
  const { id } = await params;
  const { supabase } = await getSession();

  let user;
  try {
    user = await getUserDetail(supabase, id);
  } catch (error) {
    return <AdminError error={error} />;
  }
  if (!user) notFound();

  const fields = { userId: user.id };

  return (
    <>
      <Link href="/admin/users" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg">
        <ArrowLeft className="size-4" aria-hidden="true" />
        Users
      </Link>

      <div className="mb-8 mt-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="break-all font-serif text-3xl sm:text-4xl">{user.email || "(no email)"}</h1>
          {user.isAdmin && <Badge tone="accent">Admin</Badge>}
          {user.banned && <Badge tone="danger">Banned</Badge>}
          {!user.confirmed && <Badge>Unconfirmed</Badge>}
        </div>
        <p className="mt-2 text-xs text-fg-subtle">
          <span className="font-mono">{user.id}</span> · signs in with {user.provider} · joined{" "}
          <LocalTime iso={user.createdAt} format="date" />
          {user.lastSignInAt && (
            <>
              {" "}
              · last sign-in <LocalTime iso={user.lastSignInAt} format="relative" />
            </>
          )}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="AI tokens today" value={compact(user.tokensToday)} hint="Limit 1.5M per day (UTC)" />
        <Stat label="AI tokens, 7 days" value={compact(user.tokens7d)} />
        <Stat
          label="Questions"
          value={number(user.questions)}
          hint={user.lastQuestionAt ? "Last one shown below" : "None yet"}
        />
        <Stat label="Documents uploaded" value={number(user.documents)} />
      </div>
      {user.lastQuestionAt && (
        <p className="mt-2 text-xs text-fg-subtle">
          Last question <LocalTime iso={user.lastQuestionAt} format="relative" />. What they asked stays private.
        </p>
      )}

      <div className="mt-6 grid gap-3 lg:grid-cols-2">
        <Panel title="Workspaces">
          {user.workspaces.length === 0 ? (
            <Empty>Not in any workspace.</Empty>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {user.workspaces.map((w) => (
                <li key={w.id} className="flex justify-between gap-3 py-2">
                  <Link href={`/admin/workspaces?q=${w.id}`} className="truncate hover:underline">
                    {w.name}
                  </Link>
                  <span className="shrink-0 text-fg-muted">{ROLE_LABELS[w.role] ?? w.role}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Support actions" description="Each one is logged on the overview page.">
          {user.isAdmin ? (
            <p className="text-sm text-fg-muted">
              <ShieldCheck className="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />
              Admin accounts can only be changed in the Supabase dashboard.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-x-3 gap-y-2">
                {!user.confirmed && (
                  <ActionButton action={confirmEmail} fields={fields} label="Confirm email" icon={MailCheck} />
                )}
                {user.tokensToday > 0 && (
                  <ActionButton
                    action={resetAiLimit}
                    fields={fields}
                    label="Reset today's AI usage"
                    icon={RotateCcw}
                    confirm="Let them use the full daily AI limit again today?"
                  />
                )}
                <ActionButton
                  action={setBanned}
                  fields={{ ...fields, banned: String(!user.banned) }}
                  label={user.banned ? "Unban" : "Ban"}
                  icon={Ban}
                  confirm={user.banned ? "Let them sign in again?" : "Block this account from signing in?"}
                />
              </div>
              <TypedDelete
                action={deleteUser}
                fields={fields}
                expected={user.email}
                label="Delete account"
                description="Deletes their sign-in, chats and memberships. Documents they uploaded stay in their workspaces; workspaces they own pass to the next admin or member, or are deleted if there's nobody."
              />
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
