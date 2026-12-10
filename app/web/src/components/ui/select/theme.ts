import { cva } from "class-variance-authority";

/** Select base (CVA) — text-base on mobile (≥16px), sm:text-sm. */
export const selectVariants = cva(
  "h-9 rounded-md border border-border bg-card px-2 text-base outline-none focus:ring-2 focus:ring-primary/30 sm:text-sm",
);
