import { ROLE_LABELS } from "@/lib/constants";
import LocalTime from "@/components/LocalTime";

const role = (value) => (ROLE_LABELS[value] ?? value ?? "").toLowerCase();

// Turns an audit entry into a sentence. Everything is rendered as text.
function describe({ action, target, details }) {
  switch (action) {
    case "workspace.created":
      return `created the workspace "${target}"`;
    case "workspace.renamed":
      return `renamed the workspace from "${details.from}" to "${target}"`;
    case "invite.created":
      return `created a ${role(target)} invite (${details.days} ${details.days === 1 ? "day" : "days"}, up to ${details.max_uses}, ${details.requires_approval ? "with approval" : "no approval"})`;
    case "invite.revoked":
      return "revoked an invite";
    case "request.created":
      return details.rejoin ? `asked to rejoin as ${role(details.role)}` : `asked to join as ${role(details.role)}`;
    case "request.approved":
      return `approved ${target} as ${role(details.role)}`;
    case "request.rejected":
      return `declined ${target}`;
    case "member.joined":
      return details.domain
        ? `joined as ${role(details.role)} with an @${details.domain} email`
        : `joined as ${role(details.role)} through an invite`;
    case "domain_join.enabled":
      return `let anyone with an @${target} email join as ${role(details.role)}`;
    case "domain_join.disabled":
      return `stopped people with an @${target} email joining without an invite`;
    case "member.role_changed":
      return `changed ${target} from ${role(details.from)} to ${role(details.to)}`;
    case "member.removed":
      return `removed ${target}`;
    case "member.left":
      return "left the workspace";
    case "ownership.transferred":
      return details.on_leave ? `handed ownership to ${target} and left` : `made ${target} the owner`;
    case "document.uploaded":
      return `uploaded ${target} to ${details.project}`;
    case "document.deleted":
      return `deleted ${target} from ${details.project}`;
    default:
      return action;
  }
}

function Entries({ label, entries }) {
  return (
    <div>
      <h3 className="pt-4 text-xs font-medium text-fg-muted">{label}</h3>
      {entries.length === 0 ? (
        <p className="py-3 text-sm text-fg-subtle">Nothing yet.</p>
      ) : (
        <ol className="divide-y divide-line">
          {entries.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5 text-sm">
              <span className="min-w-0 flex-1 break-words">
                <span className="font-medium">{entry.actor || "Someone"}</span>{" "}
                <span className="text-fg-muted">{describe(entry)}</span>
              </span>
              <LocalTime iso={entry.createdAt} className="font-mono text-[11px] text-fg-subtle" />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export default function ActivitySection({ access, documents }) {
  return (
    <section aria-labelledby="activity-heading">
      <div className="flex items-baseline justify-between border-b border-line pb-3">
        <h2 id="activity-heading" className="text-sm font-medium">
          Activity
        </h2>
        <span className="text-xs text-fg-subtle">Admins only · can&apos;t be edited</span>
      </div>
      <Entries label="People and access" entries={access} />
      <Entries label="Documents" entries={documents} />
    </section>
  );
}
