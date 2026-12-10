import { sql, eq, getTableColumns, type SQL } from "drizzle-orm";
import {
  tasks,
  projects,
  people,
  departments,
} from "../db/schema";
import type { DB } from "../lib/types";

/**
 * Denormalized read shape (PRD §4.4): one row per task with resolved
 * project/assignee/department names + labels[] + checklist/subtask progress,
 * so the dashboard reads a row without client-side joins.
 */

const labelsJson = sql<string>`(
  SELECT json_group_array(json_object('id', l.id, 'name', l.name, 'color', l.color))
  FROM task_labels tl JOIN labels l ON l.id = tl.label_id
  WHERE tl.task_id = ${tasks.id}
)`;
const checklistTotal = sql<number>`(SELECT count(*) FROM checklist_items ci WHERE ci.task_id = ${tasks.id})`;
const checklistDone = sql<number>`(SELECT count(*) FROM checklist_items ci WHERE ci.task_id = ${tasks.id} AND ci.done = 1)`;
const subtaskTotal = sql<number>`(SELECT count(*) FROM tasks st WHERE st.parent_task_id = ${tasks.id})`;
const subtaskDone = sql<number>`(SELECT count(*) FROM tasks st WHERE st.parent_task_id = ${tasks.id} AND st.status_category = 'done')`;

const viewColumns = {
  ...getTableColumns(tasks),
  projectName: projects.name,
  projectShortName: projects.shortName,
  projectHumanId: projects.humanId,
  projectColor: projects.color,
  assigneeName: people.name,
  departmentName: departments.name,
  labelsJson: labelsJson.as("labels_json"),
  checklistTotal: checklistTotal.as("checklist_total"),
  checklistDone: checklistDone.as("checklist_done"),
  subtaskTotal: subtaskTotal.as("subtask_total"),
  subtaskDone: subtaskDone.as("subtask_done"),
};

export type LabelChip = { id: number; name: string; color: string };
export type TaskView = Omit<
  Record<string, unknown>,
  "labelsJson"
> & {
  labels: LabelChip[];
  checklist: { total: number; done: number };
  subtasks: { total: number; done: number };
};

function mapRow(row: Record<string, unknown>): TaskView {
  const {
    labelsJson: rawLabels,
    checklistTotal: ct,
    checklistDone: cd,
    subtaskTotal: st,
    subtaskDone: sd,
    ...rest
  } = row;
  let labels: LabelChip[] = [];
  if (typeof rawLabels === "string" && rawLabels.length) {
    try {
      labels = JSON.parse(rawLabels) as LabelChip[];
    } catch {
      labels = [];
    }
  }
  return {
    ...rest,
    labels,
    checklist: { total: Number(ct ?? 0), done: Number(cd ?? 0) },
    subtasks: { total: Number(st ?? 0), done: Number(sd ?? 0) },
  };
}

function baseQuery(db: DB) {
  return db
    .select(viewColumns)
    .from(tasks)
    .leftJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(people, eq(people.id, tasks.assigneeId))
    .leftJoin(departments, eq(departments.id, tasks.departmentId))
    .$dynamic();
}

export async function fetchTaskViews(
  db: DB,
  opts: { where?: SQL; orderBy?: SQL[]; limit?: number; offset?: number } = {},
): Promise<TaskView[]> {
  let q = baseQuery(db);
  if (opts.where) q = q.where(opts.where);
  if (opts.orderBy?.length) q = q.orderBy(...opts.orderBy);
  if (opts.limit != null) q = q.limit(opts.limit);
  if (opts.offset != null) q = q.offset(opts.offset);
  const rows = await q;
  return rows.map((r) => mapRow(r as Record<string, unknown>));
}

export async function fetchTaskViewById(
  db: DB,
  id: number,
): Promise<TaskView | null> {
  const rows = await fetchTaskViews(db, { where: eq(tasks.id, id), limit: 1 });
  return rows[0] ?? null;
}

export async function countTaskViews(db: DB, where?: SQL): Promise<number> {
  const q = db
    .select({ n: sql<number>`count(*)` })
    .from(tasks)
    .$dynamic();
  const rows = await (where ? q.where(where) : q);
  return Number(rows[0]?.n ?? 0);
}
