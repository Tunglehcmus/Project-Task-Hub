import type {
  ApiChecklistItem,
  ApiTaskDetail,
  ChecklistItem,
  ListResult,
  TaskDetail,
  TaskView,
} from "@/types/task";

/**
 * Task adapters: normalise raw API rows into UI types.
 *
 * The list/board `TaskView` is a denormalised projection that already matches
 * the UI shape (its `subtasks`/`checklist` are integer *counts*, not flags), so
 * `toTask`/`toTaskList` are pass-throughs that keep the boundary explicit.
 *
 * `TaskDetail` differs: its `checklist` is an array of items whose `done` flag
 * arrives as SQLite 0/1, so `toTaskDetail` maps it to boolean.
 */

export const toTask = (raw: TaskView): TaskView => raw;

export const toTaskList = (raw: ListResult<TaskView>): ListResult<TaskView> => ({
  ...raw,
  rows: raw.rows.map(toTask),
});

const toChecklistItem = (raw: ApiChecklistItem): ChecklistItem => ({
  ...raw,
  done: raw.done !== 0,
});

export const toTaskDetail = (raw: ApiTaskDetail): TaskDetail => ({
  ...raw,
  ancestors: raw.ancestors ?? [],
  subtasks: raw.subtasks ?? [],
  checklist: raw.checklist.map(toChecklistItem),
});
