import { notFound } from "next/navigation";
import ActivitySection from "@/components/workspaces/ActivitySection";
import CompanyEmailSection from "@/components/workspaces/CompanyEmailSection";
import DangerZone from "@/components/workspaces/DangerZone";
import GeneralSection from "@/components/workspaces/GeneralSection";
import InvitesSection from "@/components/workspaces/InvitesSection";
import MembersSection from "@/components/workspaces/MembersSection";
import RequestsSection from "@/components/workspaces/RequestsSection";
import { roleAtLeast } from "@/lib/constants";
import { getSession } from "@/lib/supabase/server";
import {
  getAuditLog,
  getInvites,
  getJoinDomain,
  getMembers,
  getMembership,
  getPendingRequests,
} from "@/lib/workspaces";

export const metadata = { title: "Settings" };

export default async function SettingsPage({ params }) {
  const { workspaceId } = await params;
  const { supabase, user } = await getSession();
  const workspace = await getMembership(supabase, user?.id, workspaceId);
  if (!workspace) notFound();

  const isAdmin = roleAtLeast(workspace.role, "admin");
  // Admin-only data is also hidden by row level security; skip the queries otherwise.
  const [members, invites, requests, accessLog, documentLog, joinDomain] = await Promise.all([
    getMembers(supabase, workspace.id),
    isAdmin ? getInvites(supabase, workspace.id) : [],
    isAdmin ? getPendingRequests(supabase, workspace.id) : [],
    isAdmin ? getAuditLog(supabase, workspace.id) : [],
    isAdmin ? getAuditLog(supabase, workspace.id, { documents: true }) : [],
    isAdmin ? getJoinDomain(supabase, workspace.id) : null,
  ]);
  const emails = Object.fromEntries(members.map((m) => [m.userId, m.email]));

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="animate-reveal">
        <p className="eyebrow truncate">{workspace.name}</p>
        <h1 className="mt-3 font-serif text-4xl leading-[1.05] tracking-[-0.015em] sm:text-5xl">Settings</h1>
      </div>

      <div className="mt-10 space-y-12">
        <GeneralSection workspace={workspace} members={members} myId={user.id} />
        {isAdmin && (
          <RequestsSection workspace={workspace} requests={requests} invites={invites} emails={emails} />
        )}
        <MembersSection workspace={workspace} myId={user.id} members={members} />
        {isAdmin && <InvitesSection workspace={workspace} invites={invites} emails={emails} />}
        {isAdmin && <CompanyEmailSection workspace={workspace} setting={joinDomain} myEmail={user.email} />}
        {isAdmin && <ActivitySection access={accessLog} documents={documentLog} />}
        {workspace.role === "owner" && <DangerZone workspace={workspace} />}
      </div>
    </div>
  );
}
