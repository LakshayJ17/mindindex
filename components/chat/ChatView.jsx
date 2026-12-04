"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  FolderClosed,
  Loader2,
  PanelLeft,
  Square,
  SquarePen,
  Upload,
} from "lucide-react";
import Conversations from "@/components/chat/Conversations";
import Message from "@/components/chat/Message";
import { buttonClass, cx } from "@/components/ui";
import { MAX_QUERY_CHARS, PROJECT_COOKIE } from "@/lib/constants";
import { pluralize } from "@/lib/format";

const SUGGESTIONS = [
  "Summarize the key points",
  "What decisions or action items are mentioned?",
  "List any dates and deadlines",
  "What questions are still open?",
];

let sequence = 0;
const nextId = () => `m${++sequence}`;

// The answer arrives as one JSON event per line (see app/api/chat/route.js).
async function readEvents(body, onEvent) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const handleLine = (line) => {
    if (!line.trim()) return;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      return;
    }
    onEvent(event);
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    lines.forEach(handleLine);
  }
  handleLine(buffer + decoder.decode());
}

function errorForStatus(status) {
  if (status === 401) return "Your session expired. Refresh the page and sign in again.";
  if (status === 429) return "You're going a little fast. Wait a moment and try again.";
  return "Something went wrong. Please try again.";
}

export default function ChatView({
  workspaceId,
  canUpload,
  project,
  projects,
  conversationId: openConversationId,
  conversations: initialConversations,
  initialMessages,
  loadError,
}) {
  const router = useRouter();
  const [messages, setMessages] = useState(() =>
    initialMessages.map((m, i) => ({ ...m, id: `h${i}`, status: m.stopped ? "stopped" : "done" }))
  );
  const [conversationId, setConversationId] = useState(openConversationId);
  const [conversations, setConversations] = useState(initialConversations);
  const [showList, setShowList] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [switching, startTransition] = useTransition();

  const abortRef = useRef(null);
  const scrollRef = useRef(null);
  const textareaRef = useRef(null);
  const pinnedRef = useRef(true);
  // The open conversation, readable from async code without waiting for a render.
  const conversationRef = useRef(openConversationId);
  const mountedRef = useRef(true);

  const activeProject = projects.find((p) => p.name === project);
  const hasDocuments = projects.length > 0;
  const canSend = hasDocuments && input.trim().length > 0 && !busy;

  useEffect(() => {
    document.cookie = `${PROJECT_COOKIE}=${encodeURIComponent(project)}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
  }, [project]);

  // Follow new content only while the reader is already at the bottom.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && pinnedRef.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  // Opens a conversation (or a new chat, for null) and keeps the address bar in
  // step without reloading the page.
  function setCurrent(id) {
    conversationRef.current = id;
    setConversationId(id);
    if (!mountedRef.current) return;
    const params = new URLSearchParams({ project });
    if (id) params.set("c", id);
    window.history.replaceState(null, "", `?${params}`);
  }

  function moveToTop(id, title) {
    setConversations((list) => {
      const existing = list.find((c) => c.id === id);
      return [
        { id, title: existing?.title ?? title, updatedAt: new Date().toISOString() },
        ...list.filter((c) => c.id !== id),
      ];
    });
  }

  function forgetConversation(id) {
    setConversations((list) => list.filter((c) => c.id !== id));
    if (conversationRef.current === id) setCurrent(null);
  }

  function handleScroll() {
    const el = scrollRef.current;
    pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  const updateMessage = useCallback((id, patch) => {
    setMessages((list) =>
      list.map((m) => (m.id === id ? { ...m, ...(typeof patch === "function" ? patch(m) : patch) } : m))
    );
  }, []);

  async function send(text) {
    const query = text.trim();
    if (!query || busy || !hasDocuments) return;

    const assistantId = nextId();
    setMessages((list) => [
      ...list,
      { id: nextId(), role: "user", content: query },
      { id: assistantId, role: "assistant", content: "", sources: [], status: "searching" },
    ]);
    setInput("");
    setBusy(true);
    setNotice("");
    setAnnouncement(`Searching ${project}`);
    pinnedRef.current = true;

    const controller = new AbortController();
    abortRef.current = controller;
    const startedIn = conversationRef.current; // null for a new chat
    let createdId = null;
    let received = false;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, project, workspaceId, conversationId: startedIn }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        // Deleted elsewhere: the next question starts a new chat.
        if (res.status === 404 && startedIn) forgetConversation(startedIn);
        throw new Error(data?.message || errorForStatus(res.status));
      }

      let finished = false;
      await readEvents(res.body, (event) => {
        if (event.type === "conversation") {
          if (!startedIn) {
            createdId = event.id;
            setCurrent(event.id);
          }
          moveToTop(event.id, event.title);
        } else if (event.type === "sources") {
          updateMessage(assistantId, { sources: event.sources ?? [] });
        } else if (event.type === "delta") {
          received = true;
          updateMessage(assistantId, (m) => ({ content: m.content + event.text, status: "streaming" }));
        } else if (event.type === "done") {
          finished = true;
        } else if (event.type === "error") {
          throw new Error(event.message);
        }
      });

      if (!finished) throw new Error("The answer was cut off. Please try again.");
      updateMessage(assistantId, { status: "done" });
      setAnnouncement("Answer ready");
    } catch (err) {
      // The server keeps a new chat only if some of the answer arrived and it
      // wasn't an error, so drop it from the list otherwise.
      if (controller.signal.aborted) {
        updateMessage(assistantId, (m) => ({ status: m.content ? "stopped" : "cancelled" }));
        setAnnouncement("Stopped");
        if (createdId && !received) forgetConversation(createdId);
      } else {
        updateMessage(assistantId, {
          status: "error",
          error: err.message || "Something went wrong. Please try again.",
          query,
        });
        setAnnouncement("The answer failed");
        if (createdId) forgetConversation(createdId);
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  }

  function retry(failed) {
    setMessages((list) => {
      const index = list.findIndex((m) => m.id === failed.id);
      return index > 0 ? [...list.slice(0, index - 1), ...list.slice(index + 1)] : list;
    });
    send(failed.query);
  }

  function stop() {
    abortRef.current?.abort();
  }

  // Starts a new conversation; the current one stays in the list.
  function newChat() {
    abortRef.current?.abort();
    setMessages([]);
    setNotice("");
    setShowList(false);
    setCurrent(null);
    textareaRef.current?.focus();
  }

  function selectConversation(id) {
    setShowList(false);
    if (id === conversationRef.current) return;
    abortRef.current?.abort();
    startTransition(() =>
      router.push(`/w/${workspaceId}/chat?project=${encodeURIComponent(project)}&c=${id}`)
    );
  }

  async function removeConversation(id) {
    const previous = conversations;
    setConversations((list) => list.filter((c) => c.id !== id));
    if (id === conversationRef.current) newChat();
    try {
      const res = await fetch(`/api/chat?conversation=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) throw new Error();
    } catch {
      setConversations(previous);
      setNotice("Couldn't delete that conversation. Please try again.");
    }
  }

  function switchProject(name) {
    if (name === project) return;
    abortRef.current?.abort();
    startTransition(() => router.push(`/w/${workspaceId}/chat?project=${encodeURIComponent(name)}`));
  }

  function handleKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(input);
    } else if (event.key === "Escape" && busy) {
      stop();
    }
  }

  const list = (
    <Conversations
      conversations={conversations}
      currentId={conversationId}
      onSelect={selectConversation}
      onNew={newChat}
      onDelete={removeConversation}
      className="h-full"
    />
  );

  return (
    <div className="flex h-[calc(100dvh-3.5rem)]">
      <aside className="hidden w-64 shrink-0 border-r border-line bg-bg-raised lg:block">{list}</aside>
      {showList && (
        <div
          className="fixed inset-x-0 bottom-0 top-14 z-30 lg:hidden"
          onKeyDown={(e) => e.key === "Escape" && setShowList(false)}
        >
          <button
            type="button"
            aria-label="Close conversations"
            onClick={() => setShowList(false)}
            className="absolute inset-0 bg-bg/70"
          />
          <aside className="relative h-full w-72 max-w-[85vw] animate-fade border-r border-line bg-bg-raised shadow-xl">
            {list}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="border-b border-line">
          <div className="mx-auto flex h-12 max-w-3xl items-center gap-3 px-4 sm:px-6">
            <button
              type="button"
              onClick={() => setShowList(true)}
              aria-label="Show conversations"
              className="-ml-1 grid size-8 shrink-0 place-items-center rounded-md text-fg-muted transition-colors hover:bg-surface hover:text-fg lg:hidden"
            >
              <PanelLeft className="size-4" aria-hidden="true" />
            </button>
            {hasDocuments && (
              <ProjectPicker
                projects={projects}
                value={project}
                onChange={switchProject}
                pending={switching}
              />
            )}
            {activeProject && (
              <span className="hidden font-mono text-xs text-fg-subtle sm:inline">
                {pluralize(activeProject.count, "document")}
              </span>
            )}

            <div className="ml-auto flex items-center gap-1">
              {messages.length > 0 && (
                <button type="button" onClick={newChat} className={buttonClass({ variant: "ghost", size: "sm" })}>
                  <SquarePen className="size-3.5" aria-hidden="true" />
                  New chat
                </button>
              )}
            </div>
          </div>
        </div>
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className={cx(
            "flex-1 overflow-y-auto overscroll-contain transition-opacity",
            switching && "opacity-50"
          )}
        >
          <div className="mx-auto flex min-h-full max-w-3xl flex-col px-4 py-8 sm:px-6 sm:py-10">
            {messages.length === 0 ? (
              <EmptyState
                workspaceId={workspaceId}
                canUpload={canUpload}
                hasDocuments={hasDocuments}
                loadError={loadError}
                project={project}
                count={activeProject?.count ?? 0}
                onPick={send}
              />
            ) : (
              <div className="space-y-8">
                {messages.map((m) => (
                  <Message key={m.id} message={m} project={project} onRetry={retry} />
                ))}
              </div>
            )}
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
          className="mx-auto w-full max-w-3xl px-4 pb-4 pt-2 sm:px-6 sm:pb-6"
        >
          {notice && (
            <p role="alert" className="mb-2 text-sm text-danger">
              {notice}
            </p>
          )}
          <div className="flex items-end gap-2 rounded-2xl border border-line-strong bg-surface p-2 pl-4 shadow-[0_8px_32px_-12px_rgb(0_0_0/0.6)] transition-colors focus-within:border-fg-subtle/70">
            <label htmlFor="chat-input" className="sr-only">
              Ask a question about {project}
            </label>
            <textarea
              id="chat-input"
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              maxLength={MAX_QUERY_CHARS}
              autoFocus={hasDocuments}
              disabled={!hasDocuments}
              placeholder={
                hasDocuments ? `Ask about ${project}…` : "Upload a document to start asking questions"
              }
              className="max-h-[200px] min-h-10 flex-1 resize-none bg-transparent py-2 text-[15px] leading-6 placeholder:text-fg-subtle focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed"
            />
            {busy ? (
              <button
                type="button"
                onClick={stop}
                aria-label="Stop generating"
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-fg text-bg transition-colors hover:bg-fg-muted"
              >
                <Square className="size-3.5 fill-current" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                aria-label="Send"
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-fg transition-[background-color,transform] hover:bg-accent-hover active:scale-95 disabled:bg-surface-2 disabled:text-fg-subtle"
              >
                <ArrowUp className="size-[18px]" strokeWidth={2.25} aria-hidden="true" />
              </button>
            )}
          </div>
          <div
            className={cx(
              "mt-2 hidden justify-between gap-4 px-1 text-xs text-fg-subtle",
              hasDocuments && "sm:flex"
            )}
          >
            <span>
              Answers come only from documents in{" "}
              <span className="font-mono text-fg-muted">{project}</span>
            </span>
            {input.length > MAX_QUERY_CHARS * 0.8 ? (
              <span className="font-mono tabular-nums">
                {input.length}/{MAX_QUERY_CHARS}
              </span>
            ) : (
              <span>
                <Kbd>Enter</Kbd> to send · <Kbd>Shift</Kbd> + <Kbd>Enter</Kbd> for a new line
              </span>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

function Kbd({ children }) {
  return (
    <kbd className="rounded border border-line bg-bg-raised px-1 py-px font-mono text-[10px] text-fg-muted">
      {children}
    </kbd>
  );
}

function ProjectPicker({ projects, value, onChange, pending }) {
  const known = projects.some((p) => p.name === value);
  return (
    <div className="relative flex min-w-0 items-center">
      <label htmlFor="project-select" className="sr-only">
        Project
      </label>
      <FolderClosed
        className="pointer-events-none absolute left-2.5 size-3.5 text-fg-subtle"
        aria-hidden="true"
      />
      <select
        id="project-select"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={pending || projects.length === 0}
        className="h-8 max-w-[14rem] min-w-0 appearance-none truncate rounded-md border border-line bg-surface pl-8 pr-8 font-mono text-xs text-fg transition-colors hover:border-line-strong disabled:opacity-70"
      >
        {!known && <option value={value}>{value}</option>}
        {projects.map((p) => (
          <option key={p.name} value={p.name}>
            {p.name}
          </option>
        ))}
      </select>
      {pending ? (
        <Loader2
          className="pointer-events-none absolute right-2.5 size-3.5 animate-spin text-fg-subtle"
          aria-hidden="true"
        />
      ) : (
        <ChevronDown
          className="pointer-events-none absolute right-2.5 size-3.5 text-fg-subtle"
          aria-hidden="true"
        />
      )}
    </div>
  );
}

function EmptyState({ workspaceId, canUpload, hasDocuments, loadError, project, count, onPick }) {
  if (loadError) {
    return (
      <div className="m-auto max-w-sm animate-reveal text-center">
        <h1 className="font-serif text-3xl">We couldn&apos;t load your library</h1>
        <p className="mt-3 text-fg-muted">
          Check your connection and refresh the page. Your documents are safe.
        </p>
      </div>
    );
  }

  if (!hasDocuments) {
    return (
      <div className="m-auto flex max-w-sm animate-reveal flex-col items-center text-center">
        <span className="grid size-12 place-items-center rounded-2xl border border-line bg-surface">
          <Upload className="size-5 text-fg-muted" aria-hidden="true" />
        </span>
        <h1 className="mt-6 font-serif text-3xl sm:text-4xl">Nothing to search yet</h1>
        {canUpload ? (
          <>
            <p className="mt-3 text-fg-muted">
              Upload a PDF, Word document or slide deck and everyone in this workspace can ask
              questions about it.
            </p>
            <Link href={`/w/${workspaceId}/upload`} className={buttonClass({ className: "mt-8" })}>
              Upload a document
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </>
        ) : (
          <p className="mt-3 text-fg-muted">
            This workspace has no documents yet. You&apos;re a viewer, so ask a member or an admin to
            upload some.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="my-auto animate-reveal">
      <p className="eyebrow">Project · {project}</p>
      <h1 className="mt-4 font-serif text-4xl leading-[1.05] tracking-[-0.015em] sm:text-5xl">
        What do you want <em className="text-fg-muted">to know?</em>
      </h1>
      <p className="mt-3 text-fg-muted">
        Searching {pluralize(count, "document")}. Every answer cites the passages it came from.
      </p>
      <div className="mt-8 grid gap-2 sm:grid-cols-2">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            onClick={() => onPick(suggestion)}
            className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-bg-raised px-4 py-3 text-left text-sm text-fg-muted transition-colors hover:border-line-strong hover:bg-surface hover:text-fg"
          >
            {suggestion}
            <ArrowUpRight
              className="size-4 shrink-0 text-fg-subtle transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent"
              aria-hidden="true"
            />
          </button>
        ))}
      </div>
    </div>
  );
}
