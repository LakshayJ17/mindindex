"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowUpRight, FolderClosed, Library as LibraryIcon, Trash2 } from "lucide-react";
import FileBadge from "@/components/FileBadge";
import { useToast } from "@/components/Toaster";
import { cx } from "@/components/ui";
import LocalTime from "@/components/LocalTime";
import { formatBytes, pluralize } from "@/lib/format";

// Uploaders can remove their own documents while they're members; admins can
// remove any. The database enforces the same rule, this only hides buttons.
export default function Library({ workspaceId, userId, canUpload, isAdmin, uploaders, projects, loadError }) {
  const router = useRouter();
  const toast = useToast();
  const [removing, setRemoving] = useState(() => new Set());
  const [confirmId, setConfirmId] = useState(null);
  const [error, setError] = useState("");

  const total = projects.reduce((sum, p) => sum + p.documents.length, 0);

  async function remove(doc) {
    setConfirmId(null);
    setError("");
    setRemoving((set) => new Set(set).add(doc.id));
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(doc.id)}`, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.message);
      router.refresh();
      toast({ title: `Removed ${doc.filename}`, description: "Its passages are no longer searchable." });
    } catch (err) {
      const message = err.message || `Couldn't remove ${doc.filename}. Please try again.`;
      setError(message);
      toast({ tone: "error", title: "Couldn't remove the file", description: message });
      setRemoving((set) => {
        const next = new Set(set);
        next.delete(doc.id);
        return next;
      });
    }
  }

  return (
    <aside aria-labelledby="library-heading" className="animate-reveal lg:pt-1" style={{ animationDelay: "120ms" }}>
      <div className="flex items-baseline justify-between border-b border-line pb-3">
        <h2 id="library-heading" className="text-sm font-medium">
          Workspace library
        </h2>
        {!loadError && <span className="font-mono text-xs text-fg-subtle">{pluralize(total, "file")}</span>}
      </div>

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-1.5 text-sm text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {loadError ? (
        <p className="mt-6 text-sm text-fg-muted">
          We couldn&apos;t load your library. Refresh the page to try again.
        </p>
      ) : total === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-line p-6 text-center">
          <LibraryIcon className="mx-auto size-5 text-fg-subtle" aria-hidden="true" />
          <p className="mt-3 text-sm text-fg-muted">Nothing here yet</p>
          <p className="mt-1 text-[13px] text-fg-subtle">
            Files uploaded to this workspace appear here, grouped by project.
          </p>
        </div>
      ) : (
        <div className="mt-5 space-y-7">
          {projects.map((project) => (
            <section key={project.name} aria-label={`Project ${project.name}`}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <FolderClosed className="size-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
                  <h3 className="truncate font-mono text-xs text-fg-muted">{project.name}</h3>
                  <span className="font-mono text-[11px] text-fg-subtle">{project.documents.length}</span>
                </div>
                <Link
                  href={`/w/${workspaceId}/chat?project=${encodeURIComponent(project.name)}`}
                  className="inline-flex shrink-0 items-center gap-1 rounded text-xs text-fg-muted transition-colors hover:text-accent"
                >
                  Chat
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>

              <ul className="mt-2">
                {project.documents.map((doc) => {
                  const isRemoving = removing.has(doc.id);
                  const canRemove = isAdmin || (canUpload && doc.uploaderId === userId);
                  const uploader =
                    doc.uploaderId === userId ? "you" : (uploaders[doc.uploaderId] ?? "a former member");
                  return (
                    <li
                      key={doc.id}
                      className={cx(
                        "group -mx-2 flex items-center gap-3 rounded-lg px-2 py-2 transition-[background-color,opacity] hover:bg-surface",
                        isRemoving && "pointer-events-none opacity-40"
                      )}
                    >
                      <FileBadge extension={doc.extension} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm" title={doc.filename}>
                          {doc.filename}
                        </p>
                        <p className="font-mono text-[11px] text-fg-subtle">
                          {formatBytes(doc.size)} ·{" "}
                          {doc.status === "processing" ? (
                            <span className="text-accent/80">Processing</span>
                          ) : doc.searchable ? (
                            pluralize(doc.chunks, "passage")
                          ) : (
                            <span
                              className="text-danger"
                              title="Indexed with a different AI provider. Upload it again to search it."
                            >
                              Re-upload to search
                            </span>
                          )}{" "}
                          ·{" "}
                          <LocalTime iso={doc.createdAt} format="date" />
                        </p>
                        <p className="truncate text-[11px] text-fg-subtle" title={uploader}>
                          Added by {uploader}
                        </p>
                      </div>

                      {!canRemove ? null : confirmId === doc.id ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => remove(doc)}
                            className="h-7 rounded-md bg-danger/15 px-2 text-xs font-medium text-danger transition-colors hover:bg-danger/25"
                          >
                            Remove
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmId(null)}
                            className="h-7 rounded-md px-2 text-xs text-fg-muted transition-colors hover:text-fg"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmId(doc.id)}
                          disabled={isRemoving}
                          aria-label={`Remove ${doc.filename}`}
                          className="grid size-7 shrink-0 place-items-center rounded-md text-fg-subtle transition-[color,background-color,opacity] hover:bg-surface-2 hover:text-danger pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-visible:opacity-100"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </aside>
  );
}
