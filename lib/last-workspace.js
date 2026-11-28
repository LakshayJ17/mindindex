import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { WORKSPACE_COOKIE, normalizeProject } from "@/lib/constants";
import { getSession } from "@/lib/supabase/server";
import { getMyWorkspaces } from "@/lib/workspaces";

/** Redirects to a section of the last workspace used, or to the workspace list. */
export async function openLastWorkspace(section, searchParams = {}) {
  const { supabase, user } = await getSession();
  if (!user) redirect(`/login?next=/${section}`);

  let workspaces = [];
  try {
    workspaces = await getMyWorkspaces(supabase, user.id);
  } catch (err) {
    console.error("WORKSPACE LIST ERROR:", err);
  }
  // The cookie is only a preference: it's matched against real memberships.
  const last = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const target = workspaces.find((w) => w.id === last) ?? workspaces[0];
  if (!target) redirect("/workspaces");

  const project = normalizeProject(typeof searchParams.project === "string" ? searchParams.project : "");
  redirect(`/w/${target.id}/${section}${project ? `?project=${encodeURIComponent(project)}` : ""}`);
}
