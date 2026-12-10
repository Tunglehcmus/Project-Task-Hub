import { cva } from "class-variance-authority";

/** Input base (CVA) — text-base on mobile (≥16px, prevents iOS zoom), sm:text-sm. */
export const inputVariants = cva(
  "h-9 w-full rounded-md border border-border bg-card px-3 text-base outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/30 sm:text-sm",
);
