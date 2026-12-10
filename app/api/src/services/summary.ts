import { count, eq, sql } from "drizzle-orm";
import { tasks, projects } from "../db/schema";
import type { DB } from "../lib/types";

const ACTIVE = sql`${tasks.statusCategory} IN ('not_started','in_progress')`;

/** Cockpit counts (PRD §7): total, by-status, overdue, due-today, by-project. */
export async function getSummary(db: DB) {
  const byStatusRows = await db
    .select({ status: tasks.statusCategory, n: count() })
    .from(tasks)
    .groupBy(tasks.statusCategory);

  const byStatus: Record<string, number> = {
    not_started: 0,
    in_progress: 0,
    done: 0,
    cancelled: 0,
  };
  let total = 0;
  for (const r of byStatusRows) {
    byStatus[r.status] = r.n;
    total += r.n;
  }

  const [{ n: overdue }] = await db
    .select({ n: count() })
    .from(tasks)
    .where(
      sql`${ACTIVE} AND ${tasks.dueAt} IS NOT NULL AND datetime(${tasks.dueAt}) < datetime('now')`,
    );

  const [{ n: dueToday }] = await db
    .select({ n: count() })
    .from(tasks)
    .where(
      sql`${ACTIVE} AND ${tasks.dueAt} IS NOT NULL AND date(${tasks.dueAt}) = date('now')`,
    );

  const [{ n: noDue }] = await db
    .select({ n: count() })
    .from(tasks)
    .where(sql`${ACTIVE} AND ${tasks.dueAt} IS NULL`);

  const byProject = await db
    .select({
      projectId: tasks.projectId,
      projectName: projects.name,
      n: count(),
    })
    .from(tasks)
    .leftJoin(projects, eq(projects.id, tasks.projectId))
    .where(ACTIVE)
    .groupBy(tasks.projectId);

  return {
    total,
    byStatus,
    overdue,
    dueToday,
    noDue,
    active: byStatus.not_started + byStatus.in_progress,
    byProject: byProject.map((r) => ({
      projectId: r.projectId,
      projectName: r.projectName ?? "(Inbox)",
      count: r.n,
    })),
  };
}
