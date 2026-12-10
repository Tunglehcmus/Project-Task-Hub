import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface FieldProps {
  label: string;
  error?: string;
  children: ReactNode;
  className?: string;
}

/** Labelled form field wrapper; renders an error line when provided. */
export function Field({ label, error, children, className }: FieldProps) {
  return (
    <label className={cn("mb-3 block", className)}>
      <span className="mb-1 block text-xs font-medium text-muted-foreground">
        {label}
      </span>
      {children}
      {error && (
        <span className="mt-1 block text-xs text-destructive">{error}</span>
      )}
    </label>
  );
}
