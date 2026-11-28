import JoinCard from "@/components/workspaces/JoinCard";
import { INVITE_TOKEN } from "@/lib/constants";
import { rateLimit } from "@/lib/http";

/** Server component: looks up an invite for the signed-in user and shows it. */
export default async function JoinInvite({ supabase, userId, token }) {
  const valid = INVITE_TOKEN.test(token ?? "");
  let invite = null;
  if (valid && rateLimit(`invite-view:${userId}`, { limit: 30, windowMs: 60_000 }).ok) {
    const { data, error } = await supabase.rpc("get_invite", { p_token: token });
    if (error) console.error("INVITE LOOKUP ERROR:", error);
    invite = data?.[0] ?? null;
  }
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-14">
      <JoinCard token={valid ? token : ""} invite={invite} />
    </div>
  );
}
