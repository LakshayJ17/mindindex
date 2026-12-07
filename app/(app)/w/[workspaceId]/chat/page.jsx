import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import ChatView from "@/components/chat/ChatView";
import { currentEmbeddingId } from "@/lib/ai";
import { DEFAULT_PROJECT, PROJECT_COOKIE, isUuid, normalizeProject, roleAtLeast } from "@/lib/constants";
import { getConversation, getConversations, getHistory, getLibrary } from "@/lib/data";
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

  // `?c=` opens one of your conversations, which decides the project.
  let conversation = null;
  if (isUuid(query.c)) {
    try {
      conversation = await getConversation(supabase, query.c);
    } catch (err) {
      console.error("CONVERSATION LOAD ERROR:", err);
    }
    if (conversation?.workspaceId !== workspace.id) conversation = null;
  }

  // Otherwise prefer the project in the URL, then the last one used, then the newest.
  const requested =
    normalizeProject(typeof query.project === "string" ? query.project : "") ||
    normalizeProject(cookieStore.get(PROJECT_COOKIE)?.value ?? "");
  const project = conversation?.project ?? pickProject(projects.map((p) => p.name), requested);

  let history = [];
  let conversations = [];
  try {
    [history, conversations] = await Promise.all([
      conversation ? getHistory(supabase, conversation.id) : [],
      getConversations(supabase, workspace.id, user.id, project),
    ]);
  } catch (err) {
    console.error("HISTORY LOAD ERROR:", err);
  }

  return (
    <ChatView
      // A fresh key on every visit, so opening a conversation always shows what
      // the server just loaded rather than state left from the last one.
      key={randomUUID()}
      workspaceId={workspace.id}
      canUpload={roleAtLeast(workspace.role, "member")}
      project={project}
      projects={projects.map((p) => ({
        name: p.name,
        count: p.documents.filter((d) => d.searchable).length,
      }))}
      conversationId={conversation?.id ?? null}
      conversations={conversations}
      initialMessages={history}
      loadError={loadError}
    />
  );
}

function pickProject(names, requested) {
  if (names.length === 0) return requested || DEFAULT_PROJECT;
  return names.includes(requested) ? requested : names[0];
}
