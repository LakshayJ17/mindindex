import { redirect } from "next/navigation";
import JoinInvite from "@/components/workspaces/JoinInvite";
import { getSession } from "@/lib/supabase/server";

export const metadata = {
  title: "Join a workspace",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function JoinTokenPage({ params }) {
  const { token } = await params;
  const { supabase, user } = await getSession();
  // The proxy normally handles this and keeps the token out of the URL.
  if (!user) redirect("/login?next=/join");
  return <JoinInvite supabase={supabase} userId={user.id} token={token} />;
}
