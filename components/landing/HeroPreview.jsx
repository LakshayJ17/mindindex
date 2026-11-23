import { ArrowUp, FolderClosed } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import { cx } from "@/components/ui";

function Cite({ n }) {
  return (
    <span className="relative -top-px mx-0.5 inline-flex h-[1.1rem] min-w-[1.1rem] items-center justify-center rounded border border-line bg-surface-2 px-1 align-middle font-mono text-[10px] leading-none text-fg-muted">
      {n}
    </span>
  );
}

function SourceChip({ n, name, location, active }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs",
        active ? "border-accent/40 bg-accent/10 text-fg" : "border-line bg-bg-raised text-fg-muted"
      )}
    >
      <span className={cx("font-mono text-[10px]", active ? "text-accent" : "text-fg-subtle")}>{n}</span>
      {name}
      {location && <span className="font-mono text-[10px] text-fg-subtle">{location}</span>}
    </span>
  );
}

export default function HeroPreview({ className, style }) {
  return (
    <figure className={cx("relative", className)} style={style}>
      <figcaption className="sr-only">
        Example: MindIndex answers a question about refund policy and cites the two documents it used.
      </figcaption>
      <div
        aria-hidden="true"
        className="absolute -inset-px rounded-[1.1rem] bg-gradient-to-b from-line-strong/80 via-line/40 to-transparent"
      />
      <div className="relative overflow-hidden rounded-2xl bg-bg-raised shadow-[0_50px_100px_-40px_rgb(0_0_0/0.9)]">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <span className="inline-flex items-center gap-2 rounded-md border border-line bg-surface px-2 py-1 font-mono text-[11px] text-fg-muted">
            <FolderClosed className="size-3" aria-hidden="true" />
            customer-support
          </span>
          <span className="font-mono text-[11px] text-fg-subtle">3 documents</span>
        </div>

        <div className="space-y-6 p-5 sm:p-6">
          <div className="flex justify-end">
            <p className="max-w-[85%] rounded-2xl rounded-br-md bg-surface-2 px-4 py-2.5 text-sm leading-relaxed">
              How long do customers have to request a refund on annual plans?
            </p>
          </div>

          <div className="flex gap-3">
            <LogoMark className="mt-0.5 size-6" />
            <div className="min-w-0 text-sm leading-relaxed">
              <p>
                Annual plans can be refunded in full within <strong className="font-semibold">30 days</strong> of{" "}
                <span className="whitespace-nowrap">
                  purchase
                  <Cite n={1} />.
                </span>{" "}
                After that, refunds are prorated for unused months, but only for accounts with fewer than 10{" "}
                <span className="whitespace-nowrap">
                  seats
                  <Cite n={2} />.
                </span>
              </p>

              <p className="eyebrow mb-2 mt-5">Sources</p>
              <div className="flex flex-wrap gap-1.5">
                <SourceChip n={1} name="refund-policy.pdf" location="p. 2" active />
                <SourceChip n={2} name="support-handbook.docx" />
              </div>
              <blockquote className="mt-2 rounded-lg border border-line bg-bg p-3 text-[13px] leading-relaxed text-fg-muted">
                “…customers on annual plans may request a{" "}
                <mark className="rounded-sm bg-accent/15 px-0.5 text-fg">full refund within 30 days</mark> of the
                original purchase date…”
              </blockquote>
            </div>
          </div>
        </div>

        <div className="border-t border-line p-3">
          <div className="flex items-center gap-2 rounded-xl border border-line-strong bg-surface py-1.5 pl-3.5 pr-1.5 text-sm text-fg-subtle">
            Ask a follow-up…
            <span className="ml-auto grid size-8 place-items-center rounded-lg bg-accent text-accent-fg">
              <ArrowUp className="size-4" strokeWidth={2.25} aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>
    </figure>
  );
}
