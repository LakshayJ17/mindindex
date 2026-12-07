import Link from "next/link";
import { Eraser } from "lucide-react";
import { clearStuckUploads } from "@/lib/actions/admin";
import { getOverview, getRecentActions } from "@/lib/admin";
import { getSession } from "@/lib/supabase/server";
import { formatBytes } from "@/lib/format";
import LocalTime from "@/components/LocalTime";
import { ActionButton } from "@/components/admin/AdminActions";
import {
  AdminError,
  Breakdown,
  DailyBars,
  Empty,
  PageTitle,
  Panel,
  Stat,
  compact,
  number,
} from "@/components/admin/parts";

export const metadata = { title: "Admin" };

const ACTIONS = {
  "user.email_confirmed": "confirmed the email of",
  "user.ai_limit_reset": "reset today's AI usage for",
  "user.banned": "banned",
  "user.unbanned": "unbanned",
  "user.deleted": "deleted the account",
  "workspace.deleted": "deleted the workspace",
  "uploads.cleared": "cleared stuck uploads",
};

const percent = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : "0%");

export default async function AdminOverview() {
  const { supabase } = await getSession();
  let data;
  let actions;
  try {
    [data, actions] = await Promise.all([getOverview(supabase), getRecentActions(supabase)]);
  } catch (error) {
    return (
      <>
        <PageTitle eyebrow="MindIndex" title="Overview" />
        <AdminError error={error} />
      </>
    );
  }

  const t = data.totals;
  const days = data.daily ?? [];

  return (
    <>
      <PageTitle eyebrow="MindIndex" title="Overview">
        <p className="text-xs text-fg-subtle">Counts only. Chat text and document contents stay private.</p>
      </PageTitle>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Users" value={number(t.users)} hint={`+${number(t.newUsers7d)} this week`} />
        <Stat
          label="Active users"
          value={number(t.activeUsers7d)}
          hint={`${number(t.activeUsers1d)} today · ${number(t.activeUsers30d)} in 30 days`}
        />
        <Stat label="Questions" value={compact(t.questions)} hint={`${number(t.questions7d)} this week`} />
        <Stat label="AI tokens today" value={compact(t.tokensToday)} hint={`${compact(t.tokens7d)} in 7 days`} />
        <Stat label="Workspaces" value={number(t.workspaces)} hint={`${number(t.conversations)} conversations`} />
        <Stat
          label="Documents"
          value={number(t.documents)}
          hint={`${compact(t.passages)} passages · ${formatBytes(Number(t.storageBytes))}`}
        />
        <Stat
          label="Stopped answers"
          value={percent(t.stopped7d, t.questions7d)}
          hint="of this week's questions"
        />
        <Stat
          label="Unconfirmed emails"
          value={number(t.unconfirmed)}
          hint={t.bannedUsers ? `${number(t.bannedUsers)} banned` : "Never confirmed sign-up"}
          tone={t.unconfirmed > 0 ? "warn" : undefined}
        />
      </div>

      <div className="mt-6 grid gap-3 lg:grid-cols-2">
        <DailyBars title="Questions asked" days={days} field="questions" />
        <DailyBars title="Active users" days={days} field="activeUsers" />
        <DailyBars title="Sign-ups" days={days} field="signups" />
        <DailyBars title="AI tokens" days={days} field="tokens" format={compact} />
      </div>

      <div className="mt-6 grid gap-3 lg:grid-cols-3">
        <Panel title="Busiest workspaces" description="By questions in the last 30 days" className="lg:col-span-2">
          {data.topWorkspaces.length === 0 ? (
            <Empty />
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-fg-subtle">
                <tr>
                  <th className="pb-2 font-normal">Workspace</th>
                  <th className="pb-2 text-right font-normal">People</th>
                  <th className="pb-2 text-right font-normal">Docs</th>
                  <th className="pb-2 text-right font-normal">Questions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.topWorkspaces.map((w) => (
                  <tr key={w.id}>
                    <td className="max-w-0 truncate py-2 pr-3">
                      <Link href={`/admin/workspaces?q=${w.id}`} className="hover:underline">
                        {w.name}
                      </Link>
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums">{number(w.members)}</td>
                    <td className="py-2 text-right font-mono tabular-nums">{number(w.documents)}</td>
                    <td className="py-2 text-right font-mono tabular-nums">{number(w.questions30d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="Heaviest AI users today" description="Daily limit is 1.5M tokens">
          {data.topUsersToday.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {data.topUsersToday.map((u) => (
                <li key={u.id} className="flex justify-between gap-3 py-2">
                  <Link href={`/admin/users/${u.id}`} className="truncate hover:underline">
                    {u.email || "Deleted user"}
                  </Link>
                  <span className="font-mono text-fg-muted tabular-nums">{compact(u.tokens)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="File types">
          <Breakdown rows={data.fileTypes.map((f) => ({ label: f.extension.toUpperCase(), value: f.count }))} />
        </Panel>

        <Panel title="Sign-in methods">
          <Breakdown rows={data.signInMethods.map((p) => ({ label: p.provider, value: p.count }))} />
        </Panel>

        <Panel
          title="Needs attention"
          description="Stuck uploads and workspaces at 80% of a limit"
          action={
            t.stuckUploads > 0 && (
              <ActionButton action={clearStuckUploads} label="Clear stuck" icon={Eraser} />
            )
          }
        >
          <ul className="space-y-2 text-sm">
            <li className="flex justify-between">
              <span className="text-fg-muted">Uploads stuck over 15 minutes</span>
              <span className="font-mono tabular-nums">{number(t.stuckUploads)}</span>
            </li>
            {data.nearLimits.map((w) => (
              <li key={w.id} className="flex justify-between gap-3">
                <Link href={`/admin/workspaces?q=${w.id}`} className="truncate hover:underline">
                  {w.name}
                </Link>
                <span className="shrink-0 font-mono text-xs text-danger tabular-nums">
                  {number(w.documents)}/300 docs · {compact(w.passages)}/30k · {compact(w.messages)}/10k msgs
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel title="Admin activity" description="Every change made from this dashboard" className="mt-6">
        {actions.length === 0 ? (
          <Empty />
        ) : (
          <ol className="divide-y divide-line">
            {actions.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5 text-sm">
                <span className="min-w-0 flex-1 break-words">
                  <span className="font-medium">{a.admin || "An admin"}</span>{" "}
                  <span className="text-fg-muted">{ACTIONS[a.action] ?? a.action}</span>{" "}
                  {a.target}
                  {a.details.count ? ` (${a.details.count})` : ""}
                </span>
                <LocalTime iso={a.createdAt} format="relative" className="text-xs text-fg-subtle" />
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </>
  );
}
