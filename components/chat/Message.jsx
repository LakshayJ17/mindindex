"use client";

import { Component, memo, useRef, useState } from "react";
import { AlertCircle, Check, Copy, FileText, RotateCw } from "lucide-react";
import Markdown from "@/components/chat/Markdown";
import { LogoMark } from "@/components/Logo";
import { cx } from "@/components/ui";
import { formatLocation } from "@/lib/format";
import { toPlainText } from "@/lib/markdown";

function Message({ message, project, onRetry }) {
  if (message.role === "user") {
    return (
      <div className="flex animate-fade justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-surface-2 px-4 py-2.5 text-[15px] leading-relaxed">
          {message.content}
        </p>
      </div>
    );
  }
  return <AssistantMessage message={message} project={project} onRetry={onRetry} />;
}

export default memo(Message);

class PlainTextFallback extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <p className="whitespace-pre-wrap text-[15px] leading-7">{this.props.text}</p>;
    }
    return this.props.children;
  }
}

function AssistantMessage({ message, project, onRetry }) {
  const { id, content, status, error } = message;
  const sources = message.sources ?? [];
  const allowedLinks = new Set(sources.flatMap((s) => (Array.isArray(s.links) ? s.links : [])));
  const [activeSource, setActiveSource] = useState(null);
  const [copied, setCopied] = useState(false);
  const sourcesRef = useRef(null);

  const settled = status === "done" || status === "stopped";

  function showSource(num) {
    setActiveSource(num);
    sourcesRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(toPlainText(content));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard permission denied.
    }
  }

  return (
    <article className="flex animate-fade gap-3 sm:gap-4" aria-label="Answer">
      <LogoMark className="mt-0.5 size-6" />
      <div className="min-w-0 flex-1">
        {status === "searching" && !content && (
          <p className="shimmer-text text-[15px] leading-7">Searching {project}…</p>
        )}

        {content && (
          <PlainTextFallback text={content}>
            <Markdown
              text={content}
              citeCount={sources.length}
              onCite={showSource}
              allowedLinks={allowedLinks}
            />
          </PlainTextFallback>
        )}

        {status === "stopped" && <p className="mt-2 text-xs text-fg-subtle">Stopped</p>}
        {status === "cancelled" && (
          <p className="text-sm leading-7 text-fg-subtle">Stopped before answering.</p>
        )}

        {status === "error" && (
          <div
            role="alert"
            className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-danger/25 bg-danger/[0.06] px-3 py-2 text-sm text-danger"
          >
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">{error}</span>
            {message.query && (
              <button
                type="button"
                onClick={() => onRetry(message)}
                className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-fg transition-colors hover:bg-surface-2"
              >
                <RotateCw className="size-3.5" aria-hidden="true" />
                Try again
              </button>
            )}
          </div>
        )}

        {sources.length > 0 && content && (
          <div ref={sourcesRef} className="scroll-mb-28">
            <Sources
              id={id}
              sources={sources}
              active={activeSource}
              onSelect={setActiveSource}
            />
          </div>
        )}

        {content && settled && (
          <div className="mt-3 flex items-center gap-1">
            <button
              type="button"
              onClick={copy}
              className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-fg-subtle transition-colors hover:bg-surface hover:text-fg"
            >
              {copied ? (
                <Check className="size-3.5 text-success" aria-hidden="true" />
              ) : (
                <Copy className="size-3.5" aria-hidden="true" />
              )}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

function Sources({ id, sources, active, onSelect }) {
  const current = sources.find((s) => s.num === active);
  const panelId = `${id}-source`;

  return (
    <div className="mt-5">
      <p className="eyebrow mb-2">Sources</p>
      <ul className="flex flex-wrap gap-1.5">
        {sources.map((source) => {
          const selected = source.num === active;
          const location = formatLocation(source);
          return (
            <li key={source.num} className="min-w-0 max-w-full">
              <button
                type="button"
                aria-expanded={selected}
                aria-controls={selected ? panelId : undefined}
                onClick={() => onSelect(selected ? null : source.num)}
                className={cx(
                  "inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-colors sm:max-w-[18rem]",
                  selected
                    ? "border-accent/40 bg-accent/10 text-fg"
                    : "border-line bg-bg-raised text-fg-muted hover:border-line-strong hover:text-fg"
                )}
              >
                <span
                  className={cx(
                    "font-mono text-[10px] tabular-nums",
                    selected ? "text-accent" : "text-fg-subtle"
                  )}
                >
                  {source.num}
                </span>
                <span className="truncate">{source.filename}</span>
                {location && (
                  <span className="shrink-0 font-mono text-[10px] text-fg-subtle">{location}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {current && (
        <div
          id={panelId}
          className="mt-2 animate-fade rounded-lg border border-line bg-bg-raised p-3.5"
        >
          <div className="mb-2 flex items-center gap-2 text-xs text-fg-muted">
            <FileText className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{current.filename}</span>
            {formatLocation(current) && (
              <span className="shrink-0 font-mono text-fg-subtle">{formatLocation(current)}</span>
            )}
          </div>
          <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-fg-muted">
            {current.snippet}
            {current.snippet?.length >= 600 ? "…" : ""}
          </p>
        </div>
      )}
    </div>
  );
}
