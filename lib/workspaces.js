import { cache } from "react";
import { isUuid } from "@/lib/constants";

// Reads run with the signed-in user's token, so row level security decides
// what comes back: members see their workspaces and co-members, and only
// admins see invites, requests and the audit log.

export async function getMyWorkspaces(supabase, userId) {
  const { data, error } = await supabase
    .from("workspace_members")
    .select("role, joined_at, workspace:workspaces (id, name)")
    .eq("user_id", userId)
    .order("joined_at", { ascending: true });
  if (error) throw error;
  return data
    .filter((m) => m.workspace)
    .map((m) => ({ id: m.workspace.id, name: m.workspace.name, role: m.role }));
}

/** The caller's membership, or null if they aren't in the workspace. Cached per request. */
export const getMembership = cache(async (supabase, userId, workspaceId) => {
  if (!supabase || !userId || !isUuid(workspaceId)) return null;
  const { data, error } = await supabase
    .from("workspace_members")
    .select("role, workspace:workspaces (id, name)")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data?.workspace) return null;
  return { id: data.workspace.id, name: data.workspace.name, role: data.role };
});

/** Whether people with a company email can join, as `{ domain, role }`. */
export async function getJoinDomain(supabase, workspaceId) {
  const { data, error } = await supabase
    .from("workspaces")
    .select("join_domain, join_domain_role")
    .eq("id", workspaceId)
    .maybeSingle();
  if (error) throw error;
  return { domain: data?.join_domain ?? null, role: data?.join_domain_role ?? "member" };
}

export async function getMembers(supabase, workspaceId) {
  const { data, error } = await supabase
    .from("workspace_members")
    .select("user_id, role, email, joined_at")
    .eq("workspace_id", workspaceId)
    .order("joined_at", { ascending: true })
    .limit(100);
  if (error) throw error;
  return data.map((m) => ({ userId: m.user_id, role: m.role, email: m.email, joinedAt: m.joined_at }));
}

export async function getInvites(supabase, workspaceId) {
  const { data, error } = await supabase
    .from("workspace_invites")
    .select("id, role, requires_approval, max_uses, use_count, expires_at, revoked_at, created_by, created_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  const now = Date.now();
  return data.map((i) => ({
    id: i.id,
    role: i.role,
    requiresApproval: i.requires_approval,
    maxUses: i.max_uses,
    useCount: i.use_count,
    expiresAt: i.expires_at,
    createdBy: i.created_by,
    createdAt: i.created_at,
    active: !i.revoked_at && new Date(i.expires_at).getTime() > now && i.use_count < i.max_uses,
    revoked: Boolean(i.revoked_at),
  }));
}

export async function getPendingRequests(supabase, workspaceId) {
  const { data, error } = await supabase
    .from("join_requests")
    .select("id, user_id, email, role, invite_id, source, created_at")
    .eq("workspace_id", workspaceId)
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(100);
  if (error) throw error;
  return data.map((r) => ({
    id: r.id,
    userId: r.user_id,
    email: r.email,
    role: r.role,
    inviteId: r.invite_id,
    source: r.source,
    createdAt: r.created_at,
  }));
}

// Document events are listed separately, so a burst of uploads can't push
// changes to people and access out of view.
export async function getAuditLog(supabase, workspaceId, { documents = false, limit = 50 } = {}) {
  let query = supabase
    .from("audit_log")
    .select("id, actor_email, action, target_label, details, created_at")
    .eq("workspace_id", workspaceId);
  query = documents ? query.like("action", "document.%") : query.not("action", "like", "document.%");
  const { data, error } = await query.order("id", { ascending: false }).limit(limit);
  if (error) throw error;
  return data.map((e) => ({
    id: e.id,
    actor: e.actor_email,
    action: e.action,
    target: e.target_label,
    details: e.details ?? {},
    createdAt: e.created_at,
  }));
}

/** The caller's own requests to join other workspaces. */
export async function getMyJoinRequests(supabase, userId) {
  const { data, error } = await supabase
    .from("join_requests")
    .select("id, workspace_name, role, status, source, created_at, decided_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw error;
  return data.map((r) => ({
    id: r.id,
    workspaceName: r.workspace_name,
    role: r.role,
    status: r.status,
    source: r.source,
    createdAt: r.created_at,
    decidedAt: r.decided_at,
  }));
}

/** Workspaces the caller left or was removed from, with any request to rejoin. */
export async function getMyDepartures(supabase) {
  const { data, error } = await supabase.rpc("my_departures");
  if (error) throw error;
  return (data ?? []).map((d) => ({
    workspaceId: d.workspace_id,
    workspaceName: d.workspace_name,
    reason: d.reason,
    leftAt: d.left_at,
    requestId: d.request_id,
    requestStatus: d.request_status,
    requestUpdatedAt: d.request_updated_at,
  }));
}

/** Workspaces open to the caller's verified email domain that they can join now. */
export async function getDomainWorkspaces(supabase) {
  const { data, error } = await supabase.rpc("domain_workspaces");
  if (error) throw error;
  return (data ?? []).map((w) => ({
    id: w.workspace_id,
    name: w.workspace_name,
    role: w.role,
    ownerEmail: w.owner_email,
    memberCount: w.member_count,
  }));
}

/**
 * Pending join requests per workspace. Row level security only returns the
 * caller's own requests and those of workspaces they administer, so this can
 * run alongside getMyWorkspaces; keep only the admin workspaces' counts.
 */
export async function getPendingCounts(supabase, userId) {
  const { data, error } = await supabase
    .from("join_requests")
    .select("workspace_id, user_id")
    .eq("status", "pending")
    .limit(1000);
  if (error) throw error;
  const counts = {};
  for (const row of data) {
    if (row.user_id !== userId) counts[row.workspace_id] = (counts[row.workspace_id] ?? 0) + 1;
  }
  return counts;
}
