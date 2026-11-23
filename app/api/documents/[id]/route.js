import { NextResponse } from "next/server";
import { isSameOrigin, jsonError } from "@/lib/http";
import { createClient, getUser } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(req, { params }) {
  if (!isSameOrigin(req)) return jsonError("Cross-site requests are not allowed.", 403);

  const supabase = await createClient();
  const user = await getUser(supabase);
  if (!user) return jsonError("Please sign in.", 401);

  const { id } = await params;
  if (!UUID.test(id)) return jsonError("Document not found.", 404);

  // Cascades to the document's passages.
  const { data, error } = await supabase
    .from("documents")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");

  if (error) {
    console.error("DELETE DOCUMENT ERROR:", error);
    return jsonError("Couldn't remove this document. Please try again.", 500);
  }
  if (!data?.length) return jsonError("Document not found.", 404);

  return NextResponse.json({ success: true });
}
