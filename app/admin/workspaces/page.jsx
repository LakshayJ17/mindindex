import { deleteWorkspace } from "@/lib/actions/admin";
import { findWorkspaces } from "@/lib/admin";
import { getSession } from "@/lib/supabase/server";
import LocalTime from "@/components/LocalTime";
import { TypedDelete } from "@/components/admin/AdminActions";
import SearchBox from "@/components/admin/SearchBox";
import { AdminError, Empty, PageTitle, compact, number } from "@/components/admin/parts";

export const metadata = { title: "Workspaces · Admin" };

export default async function AdminWorkspaces({ searchParams }) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.slice(0, 200) : "";
  const { supabase } = await getSession();

  let workspaces;
  try {
    workspaces = await findWorkspaces(supabase, query);
  } catch (error) {
    return (
      <>
        <PageTitle eyebrow="Admin" title="Workspaces" />
        <AdminError error={error} />
      </>
    );
  }

  return (
    <>
      <PageTitle eyebrow="Admin" title="Workspaces" />
      <SearchBox action="/admin/workspaces" query={query} placeholder="Search by name or workspace id" />
      <p className="mb-2 text-xs text-fg-subtle">
        {query ? `Matches for "${query}"` : "Newest workspaces"} · up to 20
      </p>
      {workspaces.length === 0 ? (
        <Empty>No workspace matches that.</Empty>
      ) : (
        <ul className="space-y-3">
          {workspaces.map((w) => (
            <li key={w.id} className="rounded-2xl border border-line p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="min-w-0 truncate font-medium">{w.name}</h2>
                <span className="text-xs text-fg-subtle">
                  Created <LocalTime iso={w.createdAt} format="date" />
                </span>
              </div>
              <p className="mt-1 text-sm text-fg-muted">
                Owner {w.ownerEmail || "unknown"} · {number(w.members)} {w.members === 1 ? "person" : "people"} ·{" "}
                {number(w.documents)} docs · {compact(w.passages)} passages
              </p>
              <p className="mt-1 font-mono text-[11px] text-fg-subtle">{w.id}</p>
              {query && (
                <div className="mt-3">
                  <TypedDelete
                    action={deleteWorkspace}
                    fields={{ workspaceId: w.id }}
                    expected={w.name}
                    label="Delete workspace"
                    description="For abuse or an owner's request. Deletes every document, conversation and invite in it, and removes everyone."
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
