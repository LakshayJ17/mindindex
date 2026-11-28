import { notFound } from "next/navigation";
import { Eye } from "lucide-react";
import Library from "@/components/upload/Library";
import UploadForm from "@/components/upload/UploadForm";
import { currentEmbeddingId } from "@/lib/ai";
import { roleAtLeast } from "@/lib/constants";
import { getLibrary } from "@/lib/data";
import { getSession } from "@/lib/supabase/server";
import { getMembers, getMembership } from "@/lib/workspaces";

export const metadata = { title: "Library" };

export default async function UploadPage({ params }) {
  const { workspaceId } = await params;
  const { supabase, user } = await getSession();
  const workspace = await getMembership(supabase, user?.id, workspaceId);
  if (!workspace) notFound();

  const canUpload = roleAtLeast(workspace.role, "member");
  const isAdmin = roleAtLeast(workspace.role, "admin");

  let projects = [];
  let uploaders = {};
  let loadError = false;
  try {
    const [library, members] = await Promise.all([
      getLibrary(supabase, workspace.id, currentEmbeddingId()),
      getMembers(supabase, workspace.id),
    ]);
    projects = library;
    uploaders = Object.fromEntries(members.map((m) => [m.userId, m.email]));
  } catch (err) {
    console.error("LIBRARY LOAD ERROR:", err);
    loadError = true;
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="grid gap-14 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-16">
        <section aria-labelledby="upload-heading" className="animate-reveal">
          <p className="eyebrow truncate">{workspace.name}</p>
          <h1
            id="upload-heading"
            className="mt-3 font-serif text-4xl leading-[1.05] tracking-[-0.015em] sm:text-5xl"
          >
            {canUpload ? "Add to the library" : "Workspace library"}
          </h1>
          {canUpload ? (
            <>
              <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-fg-muted">
                Each file is split into passages and embedded so everyone in this workspace can ask
                questions about it. Group related files into a project to search them together.
              </p>
              <UploadForm workspaceId={workspace.id} projects={projects.map((p) => p.name)} />
            </>
          ) : (
            <div className="mt-6 flex max-w-lg items-start gap-3 rounded-xl border border-line bg-surface p-4">
              <Eye className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
              <p className="text-sm leading-relaxed text-fg-muted">
                You&apos;re a viewer here, so you can ask questions about these documents but not add
                or remove them. An admin can change your role.
              </p>
            </div>
          )}
        </section>

        <Library
          workspaceId={workspace.id}
          userId={user.id}
          canUpload={canUpload}
          isAdmin={isAdmin}
          uploaders={uploaders}
          projects={projects}
          loadError={loadError}
        />
      </div>
    </div>
  );
}
