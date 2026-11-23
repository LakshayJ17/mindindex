// All queries run with the signed-in user's session, so row level security
// applies. The user_id filters are for index use, not access control.

export const HISTORY_LIMIT = 200;

// `embeddingId` is the model currently configured; documents indexed with a
// different one are excluded from search until they're uploaded again.
export async function getLibrary(supabase, userId, embeddingId) {
  const { data, error } = await supabase
    .from("documents")
    .select("id, project, filename, extension, size_bytes, chunk_count, status, embedding_model, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw error;

  const projects = new Map();
  for (const doc of data) {
    if (!projects.has(doc.project)) projects.set(doc.project, []);
    projects.get(doc.project).push({
      id: doc.id,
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

export async function getHistory(supabase, userId, project, limit = HISTORY_LIMIT) {
  const { data, error } = await supabase
    .from("messages")
    .select("role, content, sources, stopped")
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
  }));
}

export async function saveExchange(supabase, project, { question, answer, sources, stopped }) {
  const { error } = await supabase.from("messages").insert([
    { project, role: "user", content: question },
    { project, role: "assistant", content: answer, sources, stopped },
  ]);
  if (error) throw error;
}

export async function clearHistory(supabase, userId, project) {
  const { error } = await supabase
    .from("messages")
    .delete()
    .eq("user_id", userId)
    .eq("project", project);
  if (error) throw error;
}
