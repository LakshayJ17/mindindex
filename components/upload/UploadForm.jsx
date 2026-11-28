"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toaster";
import { AlertCircle, ArrowRight, CheckCircle2, FolderClosed, Loader2, Upload, X } from "lucide-react";
import FileBadge from "@/components/FileBadge";
import { buttonClass, cx } from "@/components/ui";
import {
  ACCEPTED_EXTENSIONS,
  ACCEPT_ATTRIBUTE,
  DEFAULT_PROJECT,
  FORMAT_LABELS,
  MAX_UPLOAD_BYTES,
  getExtension,
  normalizeProject,
} from "@/lib/constants";
import { formatBytes, pluralize } from "@/lib/format";

const MAX_MB = MAX_UPLOAD_BYTES / (1024 * 1024);

function errorForStatus(status) {
  if (status === 401) return "Your session expired. Refresh the page and sign in again.";
  if (status === 413) return `Files can be up to ${MAX_MB} MB.`;
  if (status === 429) return "That's a lot of uploads in a short time. Wait a few minutes and try again.";
  return "Something went wrong while indexing your file. Please try again.";
}

// XHR (rather than fetch) so we can show real upload progress.
function postWithProgress(url, body, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.upload.onload = () => onProgress(1);
    xhr.onload = () => resolve({ status: xhr.status, data: xhr.response });
    xhr.onerror = () => reject(new Error("network"));
    xhr.send(body);
  });
}

export default function UploadForm({ workspaceId, projects }) {
  const router = useRouter();
  const toast = useToast();
  const inputRef = useRef(null);
  const [project, setProject] = useState(projects[0] ?? "");
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState("idle"); // idle | uploading | indexing | done | error
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);

  const slug = normalizeProject(project) || DEFAULT_PROJECT;
  const busy = phase === "uploading" || phase === "indexing";

  function chooseFile(candidate) {
    setResult(null);
    setPhase("idle");
    if (!candidate) return;

    const ext = getExtension(candidate.name);
    if (!ACCEPTED_EXTENSIONS.includes(ext)) {
      setFile(null);
      setFileError(`“${candidate.name}” isn't a supported format. Try ${FORMAT_LABELS.join(", ")}.`);
    } else if (candidate.size > MAX_UPLOAD_BYTES) {
      setFile(null);
      setFileError(`“${candidate.name}” is ${formatBytes(candidate.size)}. Files can be up to ${MAX_MB} MB.`);
    } else if (candidate.size === 0) {
      setFile(null);
      setFileError(`“${candidate.name}” is empty.`);
    } else {
      setFileError("");
      setFile(candidate);
    }
  }

  function clearFile() {
    setFile(null);
    setFileError("");
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!file || busy) return;

    setPhase("uploading");
    setProgress(0);
    setResult(null);

    const body = new FormData();
    body.set("file", file);
    body.set("project", slug);
    body.set("workspaceId", workspaceId);

    try {
      const { status, data } = await postWithProgress("/api/upload", body, (value) => {
        setProgress(value);
        if (value >= 1) setPhase("indexing");
      });

      if (status >= 200 && status < 300 && data?.success) {
        setPhase("done");
        setResult({ ok: true, ...data });
        clearFile();
        router.refresh();
        toast({
          title: `${data.filename} is ready`,
          description: `Indexed ${pluralize(data.chunks, "passage")} in ${data.project}.`,
          action: {
            href: `/w/${workspaceId}/chat?project=${encodeURIComponent(data.project)}`,
            label: "Ask about it",
          },
        });
      } else {
        const message = data?.message || errorForStatus(status);
        setPhase("error");
        setResult({ ok: false, message });
        toast({ tone: "error", title: "Upload didn't finish", description: message });
      }
    } catch {
      const message = "Upload failed. Check your connection and try again.";
      setPhase("error");
      setResult({ ok: false, message });
      toast({ tone: "error", title: "Upload didn't finish", description: message });
    }
  }

  const dropHandlers = {
    onDragEnter: (e) => {
      e.preventDefault();
      if (!busy) setDragging(true);
    },
    onDragOver: (e) => {
      e.preventDefault();
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);
    },
    onDrop: (e) => {
      e.preventDefault();
      setDragging(false);
      if (!busy) chooseFile(e.dataTransfer.files?.[0]);
    },
  };

  return (
    <div className="mt-8">
      <form
        onSubmit={handleSubmit}
        className="overflow-hidden rounded-2xl border border-line bg-bg-raised"
        aria-busy={busy}
      >
        <div className="space-y-7 p-5 sm:p-6">
          <div>
            <label htmlFor="project" className="text-sm font-medium">
              Project
            </label>
            <p id="project-hint" className="mt-1 text-[13px] text-fg-subtle">
              Files in the same project are searched together.
            </p>
            <div className="relative mt-3">
              <FolderClosed
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle"
                aria-hidden="true"
              />
              <input
                id="project"
                value={project}
                onChange={(e) => setProject(e.target.value)}
                placeholder="e.g. product-docs"
                maxLength={60}
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
                aria-describedby="project-hint project-slug"
                className="h-11 w-full rounded-lg border border-line-strong bg-bg pl-9 pr-3 font-mono text-sm placeholder:font-sans placeholder:text-fg-subtle/80 transition-colors hover:border-fg-subtle/50 focus:border-fg-subtle focus:outline-none focus-visible:outline-none disabled:opacity-60"
              />
            </div>
            <p id="project-slug" className="mt-2 min-h-4 font-mono text-xs text-fg-subtle" aria-live="polite">
              {slug !== project.trim() && (
                <>
                  Saved as <span className="text-fg-muted">{slug}</span>
                </>
              )}
            </p>
            {projects.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Existing projects">
                {projects.slice(0, 8).map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setProject(name)}
                    aria-pressed={slug === name}
                    disabled={busy}
                    className={cx(
                      "rounded-full border px-2.5 py-1 font-mono text-xs transition-colors",
                      slug === name
                        ? "border-accent/40 bg-accent/10 text-accent"
                        : "border-line text-fg-muted hover:border-line-strong hover:text-fg"
                    )}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <span className="text-sm font-medium" id="file-label">
              File
            </span>
            {file ? (
              <div className="mt-3 flex items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-3 animate-fade">
                <FileBadge extension={getExtension(file.name)} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={file.name}>
                    {file.name}
                  </p>
                  <p className="font-mono text-xs text-fg-subtle">{formatBytes(file.size)}</p>
                </div>
                <button
                  type="button"
                  onClick={clearFile}
                  disabled={busy}
                  aria-label={`Remove ${file.name}`}
                  className="grid size-8 place-items-center rounded-md text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-40"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <label
                htmlFor="file"
                {...dropHandlers}
                className={cx(
                  "mt-3 flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-11 text-center transition-colors",
                  "has-[:focus-visible]:border-accent has-[:focus-visible]:bg-accent/[0.04]",
                  dragging
                    ? "border-accent bg-accent/[0.06]"
                    : "border-line-strong hover:border-fg-subtle/60 hover:bg-surface/60"
                )}
              >
                <span
                  className={cx(
                    "grid size-11 place-items-center rounded-full border transition-colors",
                    dragging ? "border-accent/40 bg-accent/10" : "border-line bg-surface"
                  )}
                >
                  <Upload
                    className={cx("size-5 transition-colors", dragging ? "text-accent" : "text-fg-muted")}
                    aria-hidden="true"
                  />
                </span>
                <span className="text-[15px]">
                  <span className="font-medium text-fg">
                    {dragging ? "Drop to add it" : "Drop a file here"}
                  </span>{" "}
                  {!dragging && <span className="text-fg-muted">or browse</span>}
                </span>
                <span className="font-mono text-xs text-fg-subtle">
                  {FORMAT_LABELS.join(" · ")} · up to {MAX_MB} MB
                </span>
                <input
                  id="file"
                  ref={inputRef}
                  type="file"
                  accept={ACCEPT_ATTRIBUTE}
                  aria-labelledby="file-label"
                  className="sr-only"
                  disabled={busy}
                  onChange={(e) => chooseFile(e.target.files?.[0])}
                />
              </label>
            )}
            {fileError && (
              <p role="alert" className="mt-2.5 flex items-start gap-1.5 text-sm text-danger">
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {fileError}
              </p>
            )}
          </div>
        </div>
        <div className="relative flex flex-col-reverse gap-3 border-t border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-[13px] text-fg-subtle" aria-live="polite">
            {phase === "uploading" && `Uploading… ${Math.round(progress * 100)}%`}
            {phase === "indexing" && "Reading and indexing. Larger files can take a minute."}
            {!busy && (
              <>
                Adding to <span className="font-mono text-fg-muted">{slug}</span>
              </>
            )}
          </p>
          <button type="submit" disabled={!file || busy} className={buttonClass({ size: "lg" })}>
            {busy ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                {phase === "uploading" ? "Uploading" : "Indexing"}
              </>
            ) : (
              <>
                Upload & index
                <ArrowRight className="size-4" aria-hidden="true" />
              </>
            )}
          </button>

          {busy && (
            <div className="absolute inset-x-0 top-0 h-px overflow-hidden bg-line" aria-hidden="true">
              {phase === "uploading" ? (
                <div
                  className="h-full bg-accent transition-[width] duration-200"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              ) : (
                <div className="h-full w-2/5 animate-progress bg-accent" />
              )}
            </div>
          )}
        </div>
      </form>

      {result &&
        (result.ok ? (
          <div
            role="status"
            className="mt-4 flex animate-reveal flex-col gap-4 rounded-xl border border-success/25 bg-success/[0.06] p-4 sm:flex-row sm:items-center"
          >
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{result.filename} is ready</p>
                <p className="mt-0.5 text-[13px] text-fg-muted">
                  Indexed {pluralize(result.chunks, "passage")} in{" "}
                  <span className="font-mono">{result.project}</span>.
                </p>
              </div>
            </div>
            <Link
              href={`/w/${workspaceId}/chat?project=${encodeURIComponent(result.project)}`}
              className={buttonClass({ variant: "secondary", size: "sm", className: "self-start sm:self-auto" })}
            >
              Ask about it
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div
            role="alert"
            className="mt-4 flex animate-reveal items-start gap-3 rounded-xl border border-danger/25 bg-danger/[0.06] p-4"
          >
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium">Upload didn&apos;t finish</p>
              <p className="mt-0.5 text-[13px] text-fg-muted">{result.message}</p>
            </div>
          </div>
        ))}
    </div>
  );
}
