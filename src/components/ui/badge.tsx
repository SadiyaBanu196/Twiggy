import * as React from "react";
import { cn } from "@/lib/utils/cn";

type BadgeVariant = "default" | "veg" | "nonveg" | "egg" | "jain" | "muted" | "danger";

const variantStyles: Record<BadgeVariant, string> = {
  default: "bg-[var(--accent)] text-[var(--accent-foreground)] border-transparent",
  veg: "bg-emerald-500/10 text-emerald-900/90 dark:text-emerald-300 border-emerald-500/20",
  egg: "bg-amber-500/10 text-amber-900/90 dark:text-amber-300 border-amber-500/20",
  nonveg: "bg-rose-500/10 text-rose-900/90 dark:text-rose-300 border-rose-500/20",
  jain: "bg-teal-500/10 text-teal-900/90 dark:text-teal-300 border-teal-500/20",
  muted: "bg-[var(--muted)] text-[var(--muted-foreground)] border-[var(--border)]",
  danger: "bg-red-500/10 text-red-900/90 dark:text-red-300 border-red-500/20",
};

export function Badge({
  className,
  variant = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-3 py-0.5 text-xs font-medium",
        variantStyles[variant],
        className
      )}
      {...props}
    />
  );
}
