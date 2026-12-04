// All queries run with the signed-in user's token, so row level security
// limits them to workspaces the user belongs to. The explicit filters are for
// index use and clarity, not access control.

const HISTORY_LIMIT = 200;

// `embeddingId` is the model currently configured; documents indexed with a
// different one are excluded from search until they're uploaded again.
export async function getLibrary(supabase, workspaceId, embeddingId) {
  const { data, error } = await supabase
    .from("documents")
    .select("id, user_id, project, filename, extension, size_bytes, chunk_count, status, embedding_model, created_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw error;

  const projects = new Map();
  for (const doc of data) {
    if (!projects.has(doc.project)) projects.set(doc.project, []);
    projects.get(doc.project).push({
      id: doc.id,
      uploaderId: doc.user_id,
      filename: doc.filename,
      extension: doc.extension,
      size: doc.size_bytes,
      chunks: doc.chunk_count,
      status: doc.status,
      searchable: doc.status === "ready" && (!embeddingId || doc.embedding_model === embeddingId),
      createdAt: doc.created_at,
    });
  }
  return [...projects].map(([name, documents]) => ({ name, documents }));
}

// Conversations are private: each member only ever sees their own.
export async function getConversations(supabase, workspaceId, userId, project) {
  const { data, error } = await supabase
    .from("conversations")
    .select("id, title, updated_at")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .eq("project", project)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return data.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updated_at }));
}

/** One of the caller's conversations, or null. */
export async function getConversation(supabase, conversationId) {
  const { data, error } = await supabase
    .from("conversations")
    .select("id, workspace_id, project, title")
    .eq("id", conversationId)
    .maybeSingle();
  if (error) throw error;
  return data && { id: data.id, workspaceId: data.workspace_id, project: data.project, title: data.title };
}

// The title is the first question, shortened for the conversation list.
export async function startConversation(supabase, workspaceId, project, question) {
  const text = question.replace(/\s+/g, " ").trim();
  const title = text.length > 80 ? `${text.slice(0, 79).trimEnd()}…` : text || "New chat";
  const { data, error } = await supabase
    .from("conversations")
    .insert({ workspace_id: workspaceId, project, title })
    .select("id, title")
    .single();
  if (error) throw error;
  return { id: data.id, workspaceId, project, title: data.title };
}

/** Deletes one of the caller's conversations and its messages. False if not found. */
export async function deleteConversation(supabase, conversationId) {
  const { data, error } = await supabase.from("conversations").delete().eq("id", conversationId).select("id");
  if (error) throw error;
  return data.length > 0;
}

export async function getHistory(supabase, conversationId, limit = HISTORY_LIMIT) {
  const { data, error } = await supabase
    .from("messages")
    .select("role, content, sources, stopped, signature")
    .eq("conversation_id", conversationId)
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw error;

  return data.reverse().map((m) => ({
    role: m.role,
    content: m.content,
    stopped: m.stopped,
    sources: Array.isArray(m.sources) ? m.sources : [],
    signature: m.signature,
  }));
}

// `sign` adds the server's signature (see lib/history-signature.js).
// Both rows list every column: in a multi-row insert, a column missing from
// one row is sent as null rather than its default, and the insert fails.
export async function saveExchange(supabase, conversation, { question, answer, sources, stopped, sign }) {
  const { workspaceId, project } = conversation;
  const { error } = await supabase.from("messages").insert([
    {
      conversation_id: conversation.id,
      workspace_id: workspaceId,
      project,
      role: "user",
      content: question,
      sources: [],
      stopped: false,
      signature: sign("user", question),
    },
    {
      conversation_id: conversation.id,
      workspace_id: workspaceId,
      project,
      role: "assistant",
      content: answer,
      sources,
      stopped,
      signature: sign("assistant", answer),
    },
  ]);
  if (error) throw error;
}
