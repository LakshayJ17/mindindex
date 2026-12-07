import { cache } from "react";
import { isUuid } from "@/lib/constants";

// Reads for the admin dashboard. Each database function checks the caller is a
// MindIndex admin (private.platform_admins) before reading across workspaces.

/** Whether the signed-in user is a MindIndex admin. False until the admin migration has run. */
export const isPlatformAdmin = cache(async (supabase) => {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc("is_platform_admin");
  if (error) return false;
  return data === true;
});

async function rpc(supabase, fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data;
}

export async function getOverview(supabase) {
  return rpc(supabase, "admin_overview");
}

export async function findUsers(supabase, query) {
  const rows = await rpc(supabase, "admin_find_users", { p_query: query ?? "" });
  return (rows ?? []).map((u) => ({
    id: u.id,
    email: u.email,
    createdAt: u.created_at,
    lastSignInAt: u.last_sign_in_at,
    confirmed: u.confirmed,
    banned: u.banned,
    isAdmin: u.is_admin,
    workspaces: Number(u.workspaces),
  }));
}

export async function getUserDetail(supabase, userId) {
  if (!isUuid(userId)) return null;
  const { data, error } = await supabase.rpc("admin_user_detail", { p_user: userId });
  if (error?.code === "P0001") return null;
  if (error) throw error;
  return data;
}

export async function findWorkspaces(supabase, query) {
  const rows = await rpc(supabase, "admin_find_workspaces", { p_query: query ?? "" });
  return (rows ?? []).map((w) => ({
    id: w.id,
    name: w.name,
    ownerEmail: w.owner_email,
    members: Number(w.members),
    documents: Number(w.documents),
    passages: Number(w.passages),
    createdAt: w.created_at,
  }));
}

export async function getRecentActions(supabase) {
  const rows = await rpc(supabase, "admin_recent_actions");
  return (rows ?? []).map((a) => ({
    id: a.id,
    admin: a.admin_email,
    action: a.action,
    target: a.target_label,
    details: a.details ?? {},
    createdAt: a.created_at,
  }));
}
