import Link from "next/link";
import { ArrowUpRight, Link2, Users } from "lucide-react";
import CompanyWorkspaces from "@/components/workspaces/CompanyWorkspaces";
import CreateWorkspaceForm from "@/components/workspaces/CreateWorkspaceForm";
import FormerWorkspaces from "@/components/workspaces/FormerWorkspaces";
import MyRequests from "@/components/workspaces/MyRequests";
import { ROLE_LABELS, emailDomain } from "@/lib/constants";
import { getSession } from "@/lib/supabase/server";
import { getDomainWorkspaces, getMyDepartures, getMyJoinRequests, getMyWorkspaces } from "@/lib/workspaces";

export const metadata = { title: "Workspaces" };

export default async function WorkspacesPage() {
  const { supabase, user } = await getSession();

  let workspaces = [];
  let requests = [];
  let departures = [];
  let openToDomain = [];
  let loadError = false;
  try {
    [workspaces, requests, departures, openToDomain] = await Promise.all([
      getMyWorkspaces(supabase, user.id),
      getMyJoinRequests(supabase, user.id),
      getMyDepartures(supabase),
      getDomainWorkspaces(supabase),
    ]);
  } catch (err) {
    console.error("WORKSPACES LOAD ERROR:", err);
    loadError = true;
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="animate-reveal">
        <p className="eyebrow">Workspaces</p>
        <h1 className="mt-3 font-serif text-4xl leading-[1.05] tracking-[-0.015em] sm:text-5xl">
          {workspaces.length > 0 ? "Your workspaces" : "Start with a workspace"}
        </h1>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-fg-muted">
          Each team works in its own workspace, with its own documents, people and roles. Nothing is
          shared between workspaces.
        </p>
      </div>

      {loadError && (
        <p role="alert" className="mt-8 text-sm text-danger">
          We couldn&apos;t load your workspaces. Refresh the page to try again.
        </p>
      )}

      {workspaces.length > 0 && (
        <ul className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {workspaces.map((w) => (
            <li key={w.id}>
              <Link
                href={`/w/${w.id}/chat`}
                className="group flex h-full flex-col rounded-2xl border border-line bg-bg-raised p-5 transition-colors hover:border-line-strong hover:bg-surface"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 font-semibold uppercase text-fg-muted">
                    {w.name.trim()[0]}
                  </span>
                  <ArrowUpRight
                    className="size-4 text-fg-subtle transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-4 truncate font-medium" title={w.name}>
                  {w.name}
                </p>
                <p className="mt-1 text-xs text-fg-subtle">{ROLE_LABELS[w.role]}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <CompanyWorkspaces domain={emailDomain(user.email)} workspaces={openToDomain} />
      {/* Rejoin requests show on their former workspace's card instead. */}
      <MyRequests requests={requests.filter((r) => r.source !== "rejoin")} />
      <FormerWorkspaces departures={departures} />

      <div className="mt-12 grid gap-4 lg:grid-cols-2">
        <section
          id="create"
          aria-labelledby="create-heading"
          className="scroll-mt-24 rounded-2xl border border-line bg-bg-raised p-6"
        >
          <span className="grid size-9 place-items-center rounded-xl border border-line bg-surface">
            <Users className="size-4 text-accent" aria-hidden="true" />
          </span>
          <h2 id="create-heading" className="mt-4 font-medium">
            Create a workspace
          </h2>
          <p className="mt-1 text-sm text-fg-muted">
            For a team, a client or a project. Invite people once it&apos;s set up.
          </p>
          <div className="mt-5">
            <CreateWorkspaceForm autoFocus={workspaces.length === 0} />
          </div>
        </section>
        <section aria-labelledby="join-heading" className="rounded-2xl border border-dashed border-line p-6">
          <span className="grid size-9 place-items-center rounded-xl border border-line bg-surface">
            <Link2 className="size-4 text-fg-muted" aria-hidden="true" />
          </span>
          <h2 id="join-heading" className="mt-4 font-medium">
            Join your team
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-fg-muted">
            Ask an admin of your team&apos;s workspace for an invite link or QR code. Open it while
            signed in, and an admin approves your request. If your team lets your company email join,
            its workspace shows up on this page.
          </p>
        </section>
      </div>
    </div>
  );
}
