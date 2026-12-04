import { NextResponse } from "next/server";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { aiConfig, embedTexts, isProviderLimit } from "@/lib/ai";
import {
  ACCEPTED_EXTENSIONS,
  DEFAULT_PROJECT,
  cleanText,
  stripInvisible,
  MAX_UPLOAD_BYTES,
  PROJECT_COOKIE,
  getExtension,
  isUuid,
  isValidProject,
  normalizeProject,
  roleAtLeast,
} from "@/lib/constants";
import { ExtractionError, extractSections } from "@/lib/extract-text";
import { isSameOrigin, jsonError, rateLimit, tooManyRequests } from "@/lib/http";
import { createClient, getUser } from "@/lib/supabase/server";
import { getMembership } from "@/lib/workspaces";

// Embedding a large file on a rate-limited plan can take a few minutes.
export const maxDuration = 300;

const MAX_CHUNKS = 2000;
const INSERT_BATCH = 50;
const MAX_BODY_BYTES = MAX_UPLOAD_BYTES + 64 * 1024;

// A refusal with a message written for people. The steps below throw it, and
// POST turns it into a response.
class Refused extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// Database functions raise P0001 with a message meant for people.
function refusedOr(error, status) {
  return error.code === "P0001" ? new Refused(error.message, status) : error;
}

// Checks, read the file, then index it. Every failure ends up in the one catch.
export async function POST(req) {
  if (!isSameOrigin(req)) return jsonError("Cross-site requests are not allowed.", 403);

  const supabase = await createClient();
  const user = await getUser(supabase);
  if (!user) return jsonError("Please sign in to upload files.", 401);

  const limit = rateLimit(`upload:${user.id}`, { limit: 15, windowMs: 10 * 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  try {
    const upload = await readUpload(req, supabase, user.id);
    const chunks = await splitIntoChunks(upload.file, upload.extension);
    await indexDocument(supabase, upload, chunks);

    const res = NextResponse.json({
      success: true,
      message: `${upload.filename} is indexed and ready for questions.`,
      project: upload.project,
      filename: upload.filename,
      chunks: chunks.length,
    });
    res.cookies.set(PROJECT_COOKIE, upload.project, {
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30,
    });
    return res;
  } catch (err) {
    if (err instanceof Refused) return jsonError(err.message, err.status);
    if (err instanceof ExtractionError) return jsonError(err.message, 422);
    console.error("UPLOAD ERROR:", err);
    if (isProviderLimit(err)) {
      return jsonError(
        err.daily
          ? "The AI provider's daily limit is used up, so this file couldn't be indexed. Try again tomorrow, or raise the limit by turning on billing for your AI key."
          : "The AI provider is busy right now. Wait a minute and try again, or upload a smaller file.",
        429
      );
    }
    return jsonError("Something went wrong while indexing your file. Please try again.", 500);
  }
}

// Every check that runs before any AI call or database write.
async function readUpload(req, supabase, userId) {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) throw tooLarge();

  let formData;
  try {
    formData = await req.formData();
  } catch {
    throw new Refused("We couldn't read that upload. Please try again.", 400);
  }

  const file = formData.get("file");
  if (!file || typeof file === "string") throw new Refused("Please choose a file to upload.", 400);
  if (file.size === 0) throw new Refused("That file is empty.", 400);
  if (file.size > MAX_UPLOAD_BYTES) throw tooLarge();

  const extension = getExtension(file.name);
  if (!ACCEPTED_EXTENSIONS.includes(extension)) {
    throw new Refused("Upload a PDF, Word (.docx), PowerPoint (.pptx), text or Markdown file.", 415);
  }

  const workspaceId = formData.get("workspaceId");
  if (!isUuid(workspaceId)) throw new Refused("Choose a workspace first.", 400);
  const membership = await getMembership(supabase, userId, workspaceId);
  if (!membership) throw new Refused("Workspace not found.", 404);
  if (!roleAtLeast(membership.role, "member")) {
    throw new Refused("Viewers can't upload. Ask an admin to make you a member.", 403);
  }

  const rawProject = formData.get("project");
  const project = normalizeProject(typeof rawProject === "string" ? rawProject : "") || DEFAULT_PROJECT;
  if (!isValidProject(project)) throw new Refused("That project name isn't valid.", 400);

  let ai;
  try {
    ai = aiConfig();
  } catch (err) {
    console.error("AI CONFIG ERROR:", err.message);
    throw new Refused("Document indexing isn't configured on the server yet.", 503);
  }

  return { file, extension, filename: cleanFilename(file.name), workspaceId, project, embeddingId: ai.embeddingId };
}

// Reads the file's text and splits it into overlapping passages, keeping each
// one's page or slide number for citations.
async function splitIntoChunks(file, extension) {
  const sections = await extractSections(new Uint8Array(await file.arrayBuffer()), extension);
  if (sections.length === 0) {
    throw new Refused("We couldn't find any text in this file. Scanned PDFs need to be run through OCR first.", 422);
  }

  const splitter = new RecursiveCharacterTextSplitter({ chunkSize: 1000, chunkOverlap: 200 });
  const chunks = [];
  for (const section of sections) {
    for (const text of await splitter.splitText(section.text)) {
      chunks.push({ text, page: section.page ?? null, slide: section.slide ?? null });
    }
  }
  if (chunks.length > MAX_CHUNKS) {
    throw new Refused("This file has more text than we can index at once. Try splitting it into smaller files.", 422);
  }
  return chunks;
}

// The document is inserted first, so a full workspace or a revoked role fails
// before paying for embeddings. It stays "processing", hidden from search,
// until the database confirms every passage is stored. If any later step
// fails, it's deleted.
async function indexDocument(supabase, upload, chunks) {
  const { data: doc, error } = await supabase
    .from("documents")
    .insert({
      workspace_id: upload.workspaceId,
      project: upload.project,
      filename: upload.filename,
      extension: upload.extension.slice(1),
      size_bytes: upload.file.size,
      chunk_count: chunks.length,
      embedding_model: upload.embeddingId,
    })
    .select("id")
    .single();
  if (error) throw refusedOr(error, 409);

  try {
    // Count the embedding against the uploader's daily AI budget first.
    const tokens = Math.ceil(chunks.reduce((sum, c) => sum + c.text.length, 0) / 4);
    const { error: budgetError } = await supabase.rpc("use_ai_budget", { p_tokens: Math.max(1, tokens) });
    if (budgetError) throw refusedOr(budgetError, 429);

    const embeddings = await embedTexts(chunks.map((c) => c.text), { purpose: "document" });

    for (let i = 0; i < chunks.length; i += INSERT_BATCH) {
      const rows = chunks.slice(i, i + INSERT_BATCH).map((chunk, j) => ({
        document_id: doc.id,
        workspace_id: upload.workspaceId,
        chunk_index: i + j,
        content: chunk.text,
        page: chunk.page,
        slide: chunk.slide,
        embedding: embeddings[i + j],
      }));
      const { error: insertError } = await supabase.from("chunks").insert(rows);
      if (insertError) throw insertError;
    }

    // The database checks every passage is stored before making it searchable.
    const { error: readyError } = await supabase.rpc("finish_document", { p_document: doc.id });
    if (readyError) throw refusedOr(readyError, 409);
  } catch (err) {
    // Deleting the document cascades to any passages already stored.
    await supabase.from("documents").delete().eq("id", doc.id);
    throw err;
  }
}

function tooLarge() {
  return new Refused(`Files can be up to ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`, 413);
}

function cleanFilename(name) {
  const base = String(name).split(/[\\/]/).pop() ?? "";
  const cleaned = stripInvisible(cleanText(base)).replace(/[\t\n]/g, " ").trim().slice(0, 160);
  return cleaned || "document";
}
