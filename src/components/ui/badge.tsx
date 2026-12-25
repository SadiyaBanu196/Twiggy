import * as React from "react";
import { cn } from "@/lib/utils/cn";

type BadgeVariant = "default" | "veg" | "nonveg" | "egg" | "jain" | "muted" | "danger";

const variantStyles: Record<BadgeVariant, string> = {
  default: "bg-[var(--accent)] text-[var(--accent-foreground)] border-transparent",
  veg: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  egg: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  nonveg: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
  jain: "bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30",
  muted: "bg-[var(--muted)] text-[var(--muted-foreground)] border-[var(--border)]",
  danger: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30",
};

export function Badge({
  className,
  variant = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        variantStyles[variant],
        className
      )}
      {...props}
    />
  );
}
