import { cva } from "class-variance-authority";

/** Textarea base (CVA) — text-base on mobile (≥16px), sm:text-sm. */
export const textareaVariants = cva(
  "w-full rounded-md border border-border bg-card px-3 py-2 text-base outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/30 sm:text-sm",
);
