import { AlertTriangle } from "lucide-react";
import { cx } from "@/components/ui";

// Plain building blocks for the admin pages. Server components: no JavaScript sent.

export const number = (value) => new Intl.NumberFormat("en").format(Number(value) || 0);
export const compact = (value) =>
  new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(Number(value) || 0);

export function PageTitle({ eyebrow, title, children }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-3 font-serif text-4xl leading-[1.05] tracking-[-0.015em]">{title}</h1>
      </div>
      {children}
    </div>
  );
}

export function Panel({ title, description, action, className, children }) {
  return (
    <section className={cx("rounded-2xl border border-line bg-surface/40 p-5", className)}>
      {(title || action) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium">{title}</h2>
            {description && <p className="mt-0.5 text-xs text-fg-subtle">{description}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone }) {
  return (
    <div className="rounded-2xl border border-line bg-surface/40 px-4 py-3.5">
      <p className="text-xs text-fg-muted">{label}</p>
      <p className={cx("mt-1 font-mono text-2xl tabular-nums", tone === "warn" && "text-danger")}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-fg-subtle">{hint}</p>}
    </div>
  );
}

const shortDay = (iso) =>
  new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(iso));

/** 30 bars, one per UTC day. Hover (or focus) a bar for its exact value. */
export function DailyBars({ title, days, field, format = number }) {
  const values = days.map((d) => Number(d[field]) || 0);
  const max = Math.max(1, ...values);
  const total = values.reduce((sum, v) => sum + v, 0);
  return (
    <Panel title={title} description={`${format(total)} in the last 30 days`}>
      <div className="flex h-28 items-end gap-[3px]" role="img" aria-label={`${title}: ${format(total)} in 30 days`}>
        {days.map((d, i) => (
          <div
            key={d.day}
            title={`${shortDay(d.day)}: ${format(values[i])}`}
            className="group relative flex h-full flex-1 items-end"
          >
            <div
              className={cx(
                "w-full rounded-sm transition-colors",
                values[i] ? "bg-accent/70 group-hover:bg-accent" : "bg-line"
              )}
              style={{ height: values[i] ? `${Math.max(4, (values[i] / max) * 100)}%` : "2px" }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[10px] text-fg-subtle">
        <span>{days.length ? shortDay(days[0].day) : ""}</span>
        <span>Today (UTC)</span>
      </div>
    </Panel>
  );
}

/** Label, value and a proportional bar, for small breakdowns. */
export function Breakdown({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.length === 0) return <Empty />;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="text-sm">
          <div className="flex justify-between gap-3">
            <span className="truncate">{r.label}</span>
            <span className="font-mono text-fg-muted tabular-nums">{number(r.value)}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-line">
            <div className="h-full rounded-full bg-accent/70" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Empty({ children = "Nothing yet." }) {
  return <p className="py-2 text-sm text-fg-subtle">{children}</p>;
}

/** Shown when a database call is refused, e.g. the sign-in is too old. */
export function AdminError({ error }) {
  const message =
    error?.code === "P0001" && error.message
      ? error.message
      : "Couldn't load this. Check that the admin migration has run, then try again.";
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
      <p>{message}</p>
    </div>
  );
}

export function Badge({ children, tone = "muted" }) {
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium",
        tone === "danger" && "bg-danger/15 text-danger",
        tone === "accent" && "bg-accent/15 text-accent",
        tone === "muted" && "bg-surface-2 text-fg-muted"
      )}
    >
      {children}
    </span>
  );
}
