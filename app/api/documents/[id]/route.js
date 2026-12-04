import { NextResponse } from "next/server";
import { isUuid } from "@/lib/constants";
import { isSameOrigin, jsonError, rateLimit, tooManyRequests } from "@/lib/http";
import { createClient, getUser } from "@/lib/supabase/server";

export async function DELETE(req, { params }) {
  if (!isSameOrigin(req)) return jsonError("Cross-site requests are not allowed.", 403);

  const supabase = await createClient();
  const user = await getUser(supabase);
  if (!user) return jsonError("Please sign in.", 401);

  const limit = rateLimit(`delete:${user.id}`, { limit: 60, windowMs: 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const { id } = await params;
  if (!isUuid(id)) return jsonError("Document not found.", 404);

  // Row level security allows this for the uploader (if still a member or
  // above) and for workspace admins. Deleting cascades to the passages.
  const { data, error } = await supabase.from("documents").delete().eq("id", id).select("id");

  if (error) {
    console.error("DELETE DOCUMENT ERROR:", error);
    return jsonError("Couldn't remove this document. Please try again.", 500);
  }
  if (!data?.length) return jsonError("Document not found, or you can't delete it.", 404);

  return NextResponse.json({ success: true });
}
