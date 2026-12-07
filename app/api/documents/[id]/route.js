import { NextResponse } from "next/server";
import { isUuid } from "@/lib/constants";
import { Refused, caller, errorResponse } from "@/lib/http";

export async function DELETE(req, { params }) {
  try {
    const { supabase } = await caller(req, { action: "delete", limit: 60 });
    const { id } = await params;
    if (!isUuid(id)) throw new Refused("Document not found.", 404);

    // Row level security allows this for the uploader (if still a member or
    // above) and for workspace admins. Deleting cascades to the passages.
    const { data, error } = await supabase.from("documents").delete().eq("id", id).select("id");
    if (error) throw error;
    if (!data?.length) throw new Refused("Document not found, or you can't delete it.", 404);
    return NextResponse.json({ success: true });
  } catch (err) {
    return errorResponse(err, "DELETE DOCUMENT ERROR:", "Couldn't remove this document. Please try again.");
  }
}
