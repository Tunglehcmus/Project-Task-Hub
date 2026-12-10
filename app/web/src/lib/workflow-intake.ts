import { parseQuickAdd } from "./quick-add";
import type { Priority } from "@/types/task";
import type { WorkflowIntakeItem } from "@/types/workflow";

export interface IntakePreviewRow {
  rawText: string;
  title: string;
  project?: string;
  department?: string;
  assignee?: string;
  labels: string[];
  priority?: Priority;
  dueAt?: string;
  hasTitle: boolean;
}

/**
 * Parse pasted intake text (one action item per line) into preview rows using
 * the same quick-add parser the quick bar uses (#project +assignee @label
 * ^dept p1 + VI/EN dates). Blank lines are dropped; a line with no title left
 * after stripping tokens is flagged (it will be parked as needs_review).
 */
export function parseIntakeLines(
  text: string,
  refDate = new Date(),
): IntakePreviewRow[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map((line) => {
      const p = parseQuickAdd(line, refDate);
      return {
        rawText: line,
        title: p.title,
        project: p.project,
        department: p.department,
        assignee: p.assignee,
        labels: p.labels,
        priority: p.priority,
        dueAt: p.dueAt,
        hasTitle: p.title.trim().length > 0,
      };
    });
}

export function previewToItem(r: IntakePreviewRow): WorkflowIntakeItem {
  return {
    rawText: r.rawText,
    title: r.title,
    project: r.project ?? null,
    department: r.department ?? null,
    assignee: r.assignee ?? null,
    labels: r.labels,
    priority: r.priority,
    dueAt: r.dueAt ?? null,
  };
}
