import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import ChatView from "@/components/chat/ChatView";
import { currentEmbeddingId } from "@/lib/ai";
import { DEFAULT_PROJECT, PROJECT_COOKIE, normalizeProject, roleAtLeast } from "@/lib/constants";
import { getHistory, getLibrary } from "@/lib/data";
import { getSession } from "@/lib/supabase/server";
import { getMembership } from "@/lib/workspaces";

export const metadata = { title: "Chat" };

export default async function ChatPage({ params, searchParams }) {
  const [{ workspaceId }, query, cookieStore] = await Promise.all([params, searchParams, cookies()]);
  const { supabase, user } = await getSession();
  const workspace = await getMembership(supabase, user?.id, workspaceId);
  if (!workspace) notFound();

  let projects = [];
  let loadError = false;
  try {
    projects = await getLibrary(supabase, workspace.id, currentEmbeddingId());
  } catch (err) {
    console.error("LIBRARY LOAD ERROR:", err);
    loadError = true;
  }

  // Prefer the project in the URL, then the last one used, then the newest.
  const names = projects.map((p) => p.name);
  const requested =
    normalizeProject(typeof query.project === "string" ? query.project : "") ||
    normalizeProject(cookieStore.get(PROJECT_COOKIE)?.value ?? "");
  const project =
    names.length === 0
      ? requested || DEFAULT_PROJECT
      : names.includes(requested)
        ? requested
        : names[0];

  let history = [];
  try {
    history = await getHistory(supabase, workspace.id, user.id, project);
  } catch (err) {
    console.error("HISTORY LOAD ERROR:", err);
  }

  return (
    <ChatView
      key={`${workspace.id}:${project}`}
      workspaceId={workspace.id}
      canUpload={roleAtLeast(workspace.role, "member")}
      project={project}
      projects={projects.map((p) => ({
        name: p.name,
        count: p.documents.filter((d) => d.searchable).length,
      }))}
      initialMessages={history}
      loadError={loadError}
    />
  );
}
