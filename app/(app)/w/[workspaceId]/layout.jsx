import { notFound, redirect } from "next/navigation";
import { isUuid } from "@/lib/constants";
import { getSession } from "@/lib/supabase/server";
import { getMembership } from "@/lib/workspaces";

// Every page below needs membership. Pages check it again for their own data,
// and row level security enforces it on every query.
export default async function WorkspaceLayout({ children, params }) {
  const { workspaceId } = await params;
  if (!isUuid(workspaceId)) notFound();

  const { supabase, user } = await getSession();
  if (!user) redirect(`/login?next=/w/${workspaceId}/chat`);

  const workspace = await getMembership(supabase, user.id, workspaceId);
  if (!workspace) notFound();

  return children;
}
