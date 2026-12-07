import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { findUsers } from "@/lib/admin";
import { getSession } from "@/lib/supabase/server";
import LocalTime from "@/components/LocalTime";
import SearchBox from "@/components/admin/SearchBox";
import { AdminError, Badge, Empty, PageTitle } from "@/components/admin/parts";

export const metadata = { title: "Users · Admin" };

export default async function AdminUsers({ searchParams }) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.slice(0, 200) : "";
  const { supabase } = await getSession();

  let users;
  try {
    users = await findUsers(supabase, query);
  } catch (error) {
    return (
      <>
        <PageTitle eyebrow="Admin" title="Users" />
        <AdminError error={error} />
      </>
    );
  }

  return (
    <>
      <PageTitle eyebrow="Admin" title="Users" />
      <SearchBox action="/admin/users" query={query} placeholder="Search by email or user id" />
      <p className="mb-2 text-xs text-fg-subtle">
        {query ? `Matches for "${query}"` : "Newest sign-ups"} · up to 20
      </p>
      {users.length === 0 ? (
        <Empty>No one matches that.</Empty>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {users.map((u) => (
            <li key={u.id}>
              <Link
                href={`/admin/users/${u.id}`}
                className="flex items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-surface"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate font-medium">{u.email || "(no email)"}</span>
                    {u.isAdmin && <Badge tone="accent">Admin</Badge>}
                    {u.banned && <Badge tone="danger">Banned</Badge>}
                    {!u.confirmed && <Badge>Unconfirmed</Badge>}
                  </span>
                  <span className="mt-0.5 block text-xs text-fg-subtle">
                    Joined <LocalTime iso={u.createdAt} format="date" /> · {u.workspaces}{" "}
                    {u.workspaces === 1 ? "workspace" : "workspaces"}
                    {u.lastSignInAt && (
                      <>
                        {" "}
                        · last sign-in <LocalTime iso={u.lastSignInAt} format="relative" />
                      </>
                    )}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
