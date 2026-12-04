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

// Chat history is private: each member only ever sees their own messages.
export async function getHistory(supabase, workspaceId, userId, project, limit = HISTORY_LIMIT) {
  const { data, error } = await supabase
    .from("messages")
    .select("role, content, sources, stopped, signature")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .eq("project", project)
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
export async function saveExchange(supabase, workspaceId, project, { question, answer, sources, stopped, sign }) {
  const { error } = await supabase.from("messages").insert([
    {
      workspace_id: workspaceId,
      project,
      role: "user",
      content: question,
      sources: [],
      stopped: false,
      signature: sign("user", question),
    },
    {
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

export async function clearHistory(supabase, workspaceId, userId, project) {
  const { error } = await supabase
    .from("messages")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .eq("project", project);
  if (error) throw error;
}
