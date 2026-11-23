import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import ChatView from "@/components/chat/ChatView";
import { currentEmbeddingId } from "@/lib/ai";
import { DEFAULT_PROJECT, PROJECT_COOKIE, normalizeProject } from "@/lib/constants";
import { getHistory, getLibrary } from "@/lib/data";
import { getSession } from "@/lib/supabase/server";

export const metadata = { title: "Chat" };

export default async function ChatPage({ searchParams }) {
  const { supabase, user } = await getSession();
  if (!user) redirect("/login?next=/chat");

  const [params, cookieStore] = await Promise.all([searchParams, cookies()]);

  let projects = [];
  let loadError = false;
  try {
    projects = await getLibrary(supabase, user.id, currentEmbeddingId());
  } catch (err) {
    console.error("LIBRARY LOAD ERROR:", err);
    loadError = true;
  }

  // Prefer the project in the URL, then the last one used, then the newest.
  const names = projects.map((p) => p.name);
  const requested =
    normalizeProject(typeof params.project === "string" ? params.project : "") ||
    normalizeProject(cookieStore.get(PROJECT_COOKIE)?.value ?? "");
  const project =
    names.length === 0
      ? requested || DEFAULT_PROJECT
      : names.includes(requested)
        ? requested
        : names[0];

  let history = [];
  try {
    history = await getHistory(supabase, user.id, project);
  } catch (err) {
    console.error("HISTORY LOAD ERROR:", err);
  }

  return (
    <ChatView
      key={project}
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
