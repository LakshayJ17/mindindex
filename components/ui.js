export function cx(...classes) {
  return classes.filter(Boolean).join(" ");
}

const VARIANTS = {
  primary:
    "bg-accent text-accent-fg hover:bg-accent-hover disabled:bg-surface-2 disabled:text-fg-subtle disabled:opacity-100",
  secondary:
    "border border-line-strong bg-surface text-fg hover:border-fg-subtle/50 hover:bg-surface-2",
  ghost: "text-fg-muted hover:bg-surface hover:text-fg",
};

const SIZES = {
  sm: "h-8 gap-1.5 rounded-md px-3 text-xs",
  md: "h-10 gap-2 rounded-lg px-4 text-sm",
  lg: "h-12 gap-2 rounded-xl px-5 text-[15px]",
};

export function buttonClass({ variant = "primary", size = "md", className } = {}) {
  return cx(
    "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium",
    "transition-[background-color,border-color,color,transform,opacity] duration-150 active:scale-[0.98]",
    "disabled:pointer-events-none disabled:opacity-40",
    VARIANTS[variant],
    SIZES[size],
    className
  );
}
