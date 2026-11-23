import { cx } from "@/components/ui";

const TINTS = {
  pdf: "bg-[#ff7b6b]/12 text-[#ffa69a]",
  docx: "bg-[#7aa7ff]/12 text-[#a9c4ff]",
  pptx: "bg-[#ffb35c]/12 text-[#ffc98a]",
};

export default function FileBadge({ extension, size = "md" }) {
  const ext = String(extension ?? "").replace(/^\./, "").toLowerCase();
  return (
    <span
      aria-hidden="true"
      className={cx(
        "grid shrink-0 place-items-center rounded-md font-mono font-medium uppercase tracking-wide",
        size === "sm" ? "size-8 text-[9px]" : "size-10 text-[10px]",
        TINTS[ext] ?? "bg-surface-2 text-fg-muted"
      )}
    >
      {ext.slice(0, 4) || "file"}
    </span>
  );
}
