import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import JoinInvite from "@/components/workspaces/JoinInvite";
import { INVITE_COOKIE } from "@/lib/constants";
import { getSession } from "@/lib/supabase/server";

export const metadata = {
  title: "Join a workspace",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// Where people land after signing in from an invite link. The token waits in
// a short-lived cookie set by the proxy.
export default async function JoinPage() {
  const { supabase, user } = await getSession();
  if (!user) redirect("/login?next=/join");
  const token = (await cookies()).get(INVITE_COOKIE)?.value;
  if (!token) redirect("/workspaces");
  return <JoinInvite supabase={supabase} userId={user.id} token={token} />;
}
