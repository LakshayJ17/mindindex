"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isUuid } from "@/lib/constants";
import { rateLimit } from "@/lib/http";
import { createClient, getUser } from "@/lib/supabase/server";

// Anyone can POST to a Server Action, so none of these trust the page they came
// from: each database function checks the caller is a MindIndex admin, signed
// in within 12 hours, and records what it did.

const GENERIC = "Something went wrong. Please try again.";

async function call(fn, args) {
  const supabase = await createClient();
  const user = await getUser(supabase);
  if (!user) return { error: "Please sign in again." };
  if (!rateLimit(`admin:${user.id}`, { limit: 20, windowMs: 60_000 }).ok) {
    return { error: "You're going a little fast. Please wait a moment and try again." };
  }
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    if (error.code === "P0001" && error.message) return { error: error.message };
    console.error("ADMIN ERROR:", error);
    return { error: GENERIC };
  }
  return { data };
}

function field(formData, name) {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

async function userAction(formData, fn, extra, message) {
  const userId = field(formData, "userId");
  if (!isUuid(userId)) return { error: GENERIC };
  const { error } = await call(fn, { p_user: userId, ...extra });
  if (error) return { error };
  revalidatePath("/admin", "layout");
  return { message };
}

export async function confirmEmail(_state, formData) {
  return userAction(formData, "admin_confirm_email", {}, "Email confirmed. They can sign in now.");
}

export async function resetAiLimit(_state, formData) {
  return userAction(formData, "admin_reset_ai_limit", {}, "Today's AI usage reset.");
}

export async function setBanned(_state, formData) {
  const banned = field(formData, "banned") === "true";
  return userAction(
    formData,
    "admin_set_banned",
    { p_banned: banned },
    banned ? "Banned. They're signed out within the hour." : "Unbanned. They can sign in again."
  );
}

export async function deleteUser(_state, formData) {
  const userId = field(formData, "userId");
  if (!isUuid(userId)) return { error: GENERIC };
  const { error } = await call("admin_delete_user", { p_user: userId, p_confirm_email: field(formData, "confirm") });
  if (error) return { error };
  revalidatePath("/admin", "layout");
  redirect("/admin/users");
}

export async function deleteWorkspace(_state, formData) {
  const workspaceId = field(formData, "workspaceId");
  if (!isUuid(workspaceId)) return { error: GENERIC };
  const { error } = await call("admin_delete_workspace", {
    p_workspace: workspaceId,
    p_confirm_name: field(formData, "confirm"),
  });
  if (error) return { error };
  revalidatePath("/admin", "layout");
  return { message: "Workspace deleted." };
}

export async function clearStuckUploads() {
  const { data, error } = await call("admin_clear_stuck_uploads", {});
  if (error) return { error };
  revalidatePath("/admin", "layout");
  return { message: data === 0 ? "Nothing to clear." : `Cleared ${data} stuck ${data === 1 ? "upload" : "uploads"}.` };
}
