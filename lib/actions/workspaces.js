"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { renderSVG } from "uqr";
import {
  INVITE_COOKIE,
  INVITE_DAYS,
  INVITE_TOKEN,
  INVITE_USES,
  WORKSPACE_NAME_MAX,
  cleanText,
  isUuid,
  stripInvisible,
} from "@/lib/constants";
import { rateLimit } from "@/lib/http";
import { siteUrl } from "@/lib/site";
import { createClient, getUser } from "@/lib/supabase/server";

// Every action here calls a database function that checks the caller's role
// itself. The checks in this file only give faster, clearer errors.

const GENERIC = "Something went wrong. Please try again.";
const BUSY = "You're going a little fast. Please wait a moment and try again.";

function describe(error) {
  // P0001 is raised by the workspace functions with a message meant for people.
  if (error?.code === "P0001" && error.message) return error.message;
  console.error("WORKSPACE ERROR:", error);
  return GENERIC;
}

async function call(fn, args, { bucket = "workspace", limit = 30 } = {}) {
  const supabase = await createClient();
  const user = await getUser(supabase);
  if (!user) return { error: "Please sign in again." };
  if (!rateLimit(`${bucket}:${user.id}`, { limit, windowMs: 60_000 }).ok) return { error: BUSY };
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { error: describe(error) };
  return { data };
}

function field(formData, name) {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function workspaceName(formData) {
  return stripInvisible(cleanText(field(formData, "name"))).replace(/\s+/g, " ").trim();
}

function refresh(workspaceId) {
  revalidatePath(`/w/${workspaceId}`, "layout");
}

export async function createWorkspace(_state, formData) {
  const name = workspaceName(formData);
  if (!name || name.length > WORKSPACE_NAME_MAX) {
    return { error: `Use 1 to ${WORKSPACE_NAME_MAX} characters for the name.`, name };
  }
  const { data, error } = await call("create_workspace", { p_name: name }, { limit: 10 });
  if (error) return { error, name };
  revalidatePath("/", "layout");
  redirect(`/w/${data}/upload`);
}

export async function renameWorkspace(_state, formData) {
  const workspaceId = field(formData, "workspaceId");
  const name = workspaceName(formData);
  if (!isUuid(workspaceId)) return { error: GENERIC };
  if (!name || name.length > WORKSPACE_NAME_MAX) {
    return { error: `Use 1 to ${WORKSPACE_NAME_MAX} characters for the name.` };
  }
  const { error } = await call("rename_workspace", { p_workspace: workspaceId, p_name: name });
  if (error) return { error };
  revalidatePath("/", "layout");
  return { message: "Saved." };
}

export async function createInvite(_state, formData) {
  const workspaceId = field(formData, "workspaceId");
  const role = field(formData, "role");
  const days = Number(field(formData, "days"));
  const maxUses = Number(field(formData, "maxUses"));
  const requiresApproval = field(formData, "approval") !== "off";
  if (!isUuid(workspaceId) || !["member", "viewer"].includes(role)) return { error: GENERIC };
  if (!INVITE_DAYS.includes(days) || !INVITE_USES.includes(maxUses)) return { error: GENERIC };

  const { data, error } = await call(
    "create_invite",
    {
      p_workspace: workspaceId,
      p_role: role,
      p_days: days,
      p_max_uses: maxUses,
      p_requires_approval: requiresApproval,
    },
    { bucket: "invite", limit: 10 }
  );
  if (error) return { error };

  const token = data?.[0]?.invite_token;
  if (!INVITE_TOKEN.test(token ?? "")) return { error: GENERIC };
  const link = `${await siteUrl()}/join/${token}`;
  const svg = renderSVG(link, { ecc: "M", border: 2 });
  refresh(workspaceId);
  return {
    invite: {
      link,
      qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
      role,
      days,
      maxUses,
      requiresApproval,
    },
  };
}

export async function revokeInvite(_state, formData) {
  const workspaceId = field(formData, "workspaceId");
  const inviteId = field(formData, "inviteId");
  if (!isUuid(workspaceId) || !isUuid(inviteId)) return { error: GENERIC };
  const { error } = await call("revoke_invite", { p_invite: inviteId });
  if (error) return { error };
  refresh(workspaceId);
  return { message: "Revoked." };
}

export async function decideRequest(_state, formData) {
  const workspaceId = field(formData, "workspaceId");
  const requestId = field(formData, "requestId");
  const decision = field(formData, "decision");
  const role = field(formData, "role");
  if (!isUuid(workspaceId) || !isUuid(requestId) || !["approve", "reject"].includes(decision)) {
    return { error: GENERIC };
  }
  if (decision === "approve" && !["member", "viewer"].includes(role)) return { error: GENERIC };
  const { error } = await call("decide_join_request", {
    p_request: requestId,
    p_approve: decision === "approve",
    p_role: decision === "approve" ? role : null,
  });
  if (error) return { error };
  refresh(workspaceId);
  return { message: decision === "approve" ? "Approved." : "Declined." };
}

export async function changeRole(_state, formData) {
  const workspaceId = field(formData, "workspaceId");
  const userId = field(formData, "userId");
  const role = field(formData, "role");
  if (!isUuid(workspaceId) || !isUuid(userId) || !["admin", "member", "viewer"].includes(role)) {
    return { error: GENERIC };
  }
  const { error } = await call("set_member_role", { p_workspace: workspaceId, p_user: userId, p_role: role });
  if (error) return { error };
  refresh(workspaceId);
  return { message: "Role updated." };
}

export async function removeMember(_state, formData) {
  const workspaceId = field(formData, "workspaceId");
  const userId = field(formData, "userId");
  if (!isUuid(workspaceId) || !isUuid(userId)) return { error: GENERIC };
  const { error } = await call("remove_member", { p_workspace: workspaceId, p_user: userId });
  if (error) return { error };
  refresh(workspaceId);
  return { message: "Removed." };
}

export async function transferOwnership(_state, formData) {
  const workspaceId = field(formData, "workspaceId");
  const userId = field(formData, "userId");
  if (!isUuid(workspaceId) || !isUuid(userId)) return { error: GENERIC };
  const { error } = await call("transfer_ownership", { p_workspace: workspaceId, p_user: userId });
  if (error) return { error };
  refresh(workspaceId);
  return { message: "Ownership transferred." };
}

export async function leaveWorkspace(_state, formData) {
  const workspaceId = field(formData, "workspaceId");
  const newOwner = field(formData, "newOwner");
  if (!isUuid(workspaceId) || (newOwner && !isUuid(newOwner))) return { error: GENERIC };
  // Owners name the next owner; the database hands over and leaves in one step.
  const { error } = await call("leave_workspace", {
    p_workspace: workspaceId,
    p_new_owner: newOwner || null,
  });
  if (error) return { error };
  revalidatePath("/", "layout");
  redirect("/workspaces");
}

export async function deleteWorkspace(_state, formData) {
  const workspaceId = field(formData, "workspaceId");
  const confirmName = field(formData, "confirm");
  if (!isUuid(workspaceId)) return { error: GENERIC };
  const { error } = await call(
    "delete_workspace",
    { p_workspace: workspaceId, p_confirm_name: confirmName },
    { limit: 5 }
  );
  if (error) return { error };
  revalidatePath("/", "layout");
  redirect("/workspaces");
}

export async function redeemInvite(_state, formData) {
  const token = field(formData, "token");
  const workspaceId = field(formData, "workspaceId");
  if (!INVITE_TOKEN.test(token)) return { error: "This invite link isn't valid. Ask for a new one." };
  const { data, error } = await call("redeem_invite", { p_token: token }, { bucket: "join", limit: 10 });
  if (error) return { error };
  (await cookies()).delete(INVITE_COOKIE);
  if ((data === "joined" || data === "member") && isUuid(workspaceId)) {
    revalidatePath("/", "layout");
    redirect(`/w/${workspaceId}/chat`);
  }
  return { status: data };
}

export async function requestRejoin(_state, formData) {
  const workspaceId = field(formData, "workspaceId");
  if (!isUuid(workspaceId)) return { error: GENERIC };
  const { data, error } = await call("request_rejoin", { p_workspace: workspaceId }, { bucket: "join", limit: 10 });
  if (error) return { error };
  if (data === "member") {
    revalidatePath("/", "layout");
    redirect(`/w/${workspaceId}/chat`);
  }
  revalidatePath("/workspaces");
  return { message: "Request sent. An admin needs to approve it." };
}

// The database always uses the owner's own verified email domain; nothing
// here chooses it.
export async function setJoinDomain(_state, formData) {
  const workspaceId = field(formData, "workspaceId");
  const enabled = field(formData, "enabled") === "on";
  const role = field(formData, "role") || "member";
  if (!isUuid(workspaceId) || !["member", "viewer"].includes(role)) return { error: GENERIC };
  const { data, error } = await call("set_join_domain", {
    p_workspace: workspaceId,
    p_enabled: enabled,
    p_role: role,
  });
  if (error) return { error };
  refresh(workspaceId);
  return { message: data ? `On for @${data}.` : "Turned off." };
}

export async function joinByDomain(_state, formData) {
  const workspaceId = field(formData, "workspaceId");
  if (!isUuid(workspaceId)) return { error: GENERIC };
  const { error } = await call("join_by_domain", { p_workspace: workspaceId }, { bucket: "join", limit: 10 });
  if (error) return { error };
  revalidatePath("/", "layout");
  redirect(`/w/${workspaceId}/chat`);
}

export async function cancelJoinRequest(_state, formData) {
  const requestId = field(formData, "requestId");
  if (!isUuid(requestId)) return { error: GENERIC };
  const { error } = await call("cancel_join_request", { p_request: requestId });
  if (error) return { error };
  revalidatePath("/workspaces");
  return { message: "Request cancelled." };
}
