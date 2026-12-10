import { count, eq, sql } from "drizzle-orm";
import type { SQLiteUpdateSetSource } from "drizzle-orm/sqlite-core";
import { tasks, people, projects, departments, labels, taskLabels, taskEvents } from "../db/schema";
import { eventValues } from "../lib/events";
import { badRequest, notFound } from "../lib/errors";
import type { Actor, DB } from "../lib/types";
import {
  buildWhere,
  type ListParams,
} from "./tasks";
import {
  lookupId,
  resolveMasterId,
  resolveProject,
  resolveDepartment,
  resolvePerson,
  type Ref,
} from "./masterdata";

const NOW = sql`(datetime('now'))`;
type Entity = "person" | "department" | "project" | "label";

const REF_COL = {
  person: tasks.assigneeId,
  department: tasks.departmentId,
  project: tasks.projectId,
} as const;
const SET_KEY = {
  person: "assigneeId",
  department: "departmentId",
  project: "projectId",
} as const;
const TABLE = { person: people, department: departments, project: projects, label: labels };

async function lookupMergeId(db: DB, entity: Entity, ref: Ref): Promise<number | null> {
  if (entity === "label") return resolveMasterId(db, "label", ref);
  return lookupId(db, entity, ref);
}

async function mergeLabel(
  db: DB,
  actor: Actor,
  p: { from: Ref; to: Ref; dryRun?: boolean },
) {
  const dryRun = p.dryRun !== false;
  const fromId = await lookupMergeId(db, "label", p.from);
  const toId = await lookupMergeId(db, "label", p.to);
  if (fromId == null) throw notFound(`label "${String(p.from)}"`);
  if (toId == null) throw notFound(`label "${String(p.to)}"`);
  if (fromId === toId) throw badRequest("from and to are the same entity");

  const rows = await db
    .select({ taskId: taskLabels.taskId })
    .from(taskLabels)
    .where(eq(taskLabels.labelId, fromId));
  const affectedTasks = rows.length;

  if (dryRun)
    return { entity: "label" as const, fromId, toId, affectedTasks, wouldDelete: true, dryRun: true };

  const ops: unknown[] = [
    ...rows.map((r) =>
      db
        .insert(taskLabels)
        .values({ taskId: r.taskId, labelId: toId })
        .onConflictDoNothing(),
    ),
    db.delete(taskLabels).where(eq(taskLabels.labelId, fromId)),
    db.insert(taskEvents).values(
      eventValues({
        taskId: null,
        eventType: "merged",
        actor,
        payload: { entity: "label", fromId, toId, affectedTasks },
      }),
    ),
    db.delete(labels).where(eq(labels.id, fromId)),
  ];
  await db.batch(ops as unknown as Parameters<typeof db.batch>[0]);
  return { entity: "label" as const, fromId, toId, reassignedTasks: affectedTasks, merged: true };
}

/**
 * Merge one master-data row INTO another: re-point every referencing task
 * (+ projects.owner_id / department_id where relevant) from `from` to `to`,
 * write one `merged` audit event, then delete `from`. Atomic via db.batch.
 * dryRun (default) only reports the affected count.
 */
export async function mergeEntity(
  db: DB,
  actor: Actor,
  p: { entity: Entity; from: Ref; to: Ref; dryRun?: boolean },
) {
  if (p.entity === "label") return mergeLabel(db, actor, p);

  const dryRun = p.dryRun !== false;
  const fromId = await lookupMergeId(db, p.entity, p.from);
  const toId = await lookupMergeId(db, p.entity, p.to);
  if (fromId == null) throw notFound(`${p.entity} "${String(p.from)}"`);
  if (toId == null) throw notFound(`${p.entity} "${String(p.to)}"`);
  if (fromId === toId) throw badRequest("from and to are the same entity");

  const col = REF_COL[p.entity];
  const [{ n }] = await db
    .select({ n: count() })
    .from(tasks)
    .where(eq(col, fromId));
  const affectedTasks = Number(n);
  let affectedProjects = 0;
  let affectedPeople = 0;
  if (p.entity === "person") {
    const [{ n }] = await db
      .select({ n: count() })
      .from(projects)
      .where(eq(projects.ownerId, fromId));
    affectedProjects = Number(n);
  } else if (p.entity === "department") {
    const [{ n: projectCount }] = await db
      .select({ n: count() })
      .from(projects)
      .where(eq(projects.departmentId, fromId));
    const [{ n: peopleCount }] = await db
      .select({ n: count() })
      .from(people)
      .where(eq(people.departmentId, fromId));
    affectedProjects = Number(projectCount);
    affectedPeople = Number(peopleCount);
  }

  if (dryRun)
    return {
      entity: p.entity,
      fromId,
      toId,
      affectedTasks,
      affectedProjects,
      affectedPeople,
      wouldDelete: true,
      dryRun: true,
    };

  const taskSet: SQLiteUpdateSetSource<typeof tasks> = { updatedAt: NOW };
  taskSet[SET_KEY[p.entity]] = toId;
  const ops: unknown[] = [
    db.update(tasks).set(taskSet).where(eq(col, fromId)),
  ];
  if (p.entity === "person") {
    ops.push(
      db.update(projects).set({ ownerId: toId }).where(eq(projects.ownerId, fromId)),
    );
  } else if (p.entity === "department") {
    ops.push(
      db.update(projects).set({ departmentId: toId }).where(eq(projects.departmentId, fromId)),
    );
    ops.push(
      db.update(people).set({ departmentId: toId }).where(eq(people.departmentId, fromId)),
    );
  }
  ops.push(
    db.insert(taskEvents).values(
      eventValues({
        taskId: null,
        eventType: "merged",
        actor,
        payload: { entity: p.entity, fromId, toId, affectedTasks, affectedProjects, affectedPeople },
      }),
    ),
  );
  ops.push(db.delete(TABLE[p.entity]).where(eq(TABLE[p.entity].id, fromId)));

  await db.batch(ops as unknown as Parameters<typeof db.batch>[0]);
  return {
    entity: p.entity,
    fromId,
    toId,
    reassignedTasks: affectedTasks,
    reassignedProjects: affectedProjects,
    reassignedPeople: affectedPeople,
    merged: true,
  };
}

/* ------------------------------------------------------------------ */
/* Duplicate detection — owner-only assist behind the merge UI          */
/* ------------------------------------------------------------------ */

export type DupEntity = "project" | "person" | "department" | "label";
export type DuplicateMember = { id: number; name: string; humanId?: string | null; usage: number };
export type DuplicateGroup = {
  canonicalId: number; // suggested keep = highest usage (tie → lowest id)
  members: DuplicateMember[];
  confidence: "high" | "medium";
  reason: string;
};

const HTML_ENTITY: Record<string, string> = {
  "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " ",
};
function decodeEntities(s: string): string {
  return s.replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp);/g, (m) => HTML_ENTITY[m] ?? m);
}
/** Strong normalize: decode HTML entities, lowercase, drop punctuation, collapse spaces (keeps diacritics). */
function normStrong(s: string): string {
  return decodeEntities(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
/** Diacritic-folded token set for fuzzy matching. */
function looseTokens(s: string): Set<string> {
  const folded = normStrong(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");
  return new Set(folded.split(" ").filter(Boolean));
}
function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
function isSubset(a: Set<string>, b: Set<string>): boolean {
  if (a.size === 0 || a.size >= b.size) return false;
  for (const t of a) if (!b.has(t)) return false;
  return true;
}
/** Fuzzy same-entity duplicate: token-subset (abbrev/extension) or high edit-distance similarity. */
function fuzzyMatch(a: string, b: string): string | null {
  const ta = looseTokens(a), tb = looseTokens(b);
  if (isSubset(ta, tb) || isSubset(tb, ta)) return "Một tên là tập con của tên kia (viết tắt / mở rộng)";
  const fa = [...ta].sort().join(" "), fb = [...tb].sort().join(" ");
  if (fa && fb) {
    const ratio = 1 - levenshtein(fa, fb) / Math.max(fa.length, fb.length);
    if (ratio >= 0.85) return "Tên gần giống nhau (khác biệt nhỏ / lỗi gõ)";
  }
  return null;
}
function buildGroup(members: DuplicateMember[], confidence: "high" | "medium", reason: string): DuplicateGroup {
  const sorted = [...members].sort((x, y) => y.usage - x.usage || x.id - y.id);
  return { canonicalId: sorted[0].id, members: sorted, confidence, reason };
}
/** Group rows: pass 1 exact-after-normalize (high), pass 2 fuzzy union-find (medium). */
function detectGroups(rows: DuplicateMember[]): DuplicateGroup[] {
  const groups: DuplicateGroup[] = [];
  const used = new Set<number>();

  const byNorm = new Map<string, DuplicateMember[]>();
  for (const r of rows) {
    const k = normStrong(r.name);
    if (!k) continue;
    const arr = byNorm.get(k);
    if (arr) arr.push(r);
    else byNorm.set(k, [r]);
  }
  for (const members of byNorm.values()) {
    if (members.length < 2) continue;
    members.forEach((m) => used.add(m.id));
    groups.push(buildGroup(members, "high", "Tên trùng sau khi chuẩn hóa (hoa/thường, dấu câu, HTML-entity, khoảng trắng)"));
  }

  const rest = rows.filter((r) => !used.has(r.id));
  const parent = new Map<number, number>(rest.map((r) => [r.id, r.id]));
  const find = (x: number): number => {
    let p = parent.get(x)!;
    while (p !== parent.get(p)!) p = parent.get(p)!;
    parent.set(x, p);
    return p;
  };
  const reasons = new Map<number, string>();
  for (let i = 0; i < rest.length; i++)
    for (let j = i + 1; j < rest.length; j++) {
      const why = fuzzyMatch(rest[i].name, rest[j].name);
      if (!why) continue;
      const ri = find(rest[i].id), rj = find(rest[j].id);
      if (ri !== rj) parent.set(ri, rj);
      reasons.set(find(rest[i].id), why);
    }
  const comps = new Map<number, DuplicateMember[]>();
  for (const r of rest) {
    const root = find(r.id);
    const arr = comps.get(root);
    if (arr) arr.push(r);
    else comps.set(root, [r]);
  }
  for (const [root, members] of comps) {
    if (members.length < 2) continue;
    groups.push(buildGroup(members, "medium", reasons.get(root) ?? "Tên gần giống nhau"));
  }

  return groups.sort((a, b) =>
    a.confidence === b.confidence ? b.members.length - a.members.length : a.confidence === "high" ? -1 : 1,
  );
}

/**
 * Find likely-duplicate master rows for one entity, ranked, with a suggested
 * canonical (highest usage). Deterministic — runs in the Worker, no external AI.
 */
export async function findDuplicates(db: DB, entity: DupEntity): Promise<{ entity: DupEntity; groups: DuplicateGroup[] }> {
  // Usage = how many tasks reference each master row (task_labels for labels).
  // Computed via a grouped count + JS join, not a correlated subquery.
  let rows: DuplicateMember[];
  if (entity === "project") {
    const [base, counts] = await Promise.all([
      db.select({ id: projects.id, name: projects.name, humanId: projects.humanId }).from(projects),
      db.select({ id: tasks.projectId, n: count() }).from(tasks).groupBy(tasks.projectId),
    ]);
    const usage = new Map(counts.map((c) => [c.id, Number(c.n)]));
    rows = base.map((r) => ({ ...r, usage: usage.get(r.id) ?? 0 }));
  } else if (entity === "person") {
    const [base, counts] = await Promise.all([
      db.select({ id: people.id, name: people.name }).from(people),
      db.select({ id: tasks.assigneeId, n: count() }).from(tasks).groupBy(tasks.assigneeId),
    ]);
    const usage = new Map(counts.map((c) => [c.id, Number(c.n)]));
    rows = base.map((r) => ({ ...r, usage: usage.get(r.id) ?? 0 }));
  } else if (entity === "department") {
    const [base, counts] = await Promise.all([
      db.select({ id: departments.id, name: departments.name }).from(departments),
      db.select({ id: tasks.departmentId, n: count() }).from(tasks).groupBy(tasks.departmentId),
    ]);
    const usage = new Map(counts.map((c) => [c.id, Number(c.n)]));
    rows = base.map((r) => ({ ...r, usage: usage.get(r.id) ?? 0 }));
  } else {
    const [base, counts] = await Promise.all([
      db.select({ id: labels.id, name: labels.name }).from(labels),
      db.select({ id: taskLabels.labelId, n: count() }).from(taskLabels).groupBy(taskLabels.labelId),
    ]);
    const usage = new Map(counts.map((c) => [c.id, Number(c.n)]));
    rows = base.map((r) => ({ ...r, usage: usage.get(r.id) ?? 0 }));
  }
  return { entity, groups: detectGroups(rows) };
}

/* ------------------------------------------------------------------ */
/* Bulk assign                                                         */
/* ------------------------------------------------------------------ */

export type BulkFilter = {
  status?: string;
  project?: Ref;
  department?: Ref;
  assignee?: Ref;
  label?: Ref;
  q?: string;
  dueBefore?: string;
  sourceRefPrefix?: string;
  parentId?: number;
};
export type BulkSet = {
  project?: Ref | null;
  department?: Ref | null;
  assignee?: Ref | null;
};

async function resolveFilterId(
  db: DB,
  kind: "project" | "department" | "person",
  v: Ref,
  label: string,
): Promise<number> {
  const id = await lookupId(db, kind, v);
  if (id == null) throw badRequest(`${label} "${String(v)}" not found`);
  return id;
}

/**
 * Set project/department/assignee on every task matching a filter (reuses the
 * task list filter + a source_ref prefix). null in `set` clears the field.
 * dryRun (default) returns matched count + sample ids.
 */
export async function bulkAssign(
  db: DB,
  actor: Actor,
  p: { filter: BulkFilter; set: BulkSet; noCreate?: boolean; dryRun?: boolean },
) {
  const dryRun = p.dryRun !== false;
  const f = p.filter;

  const params: ListParams = {
    status: f.status,
    q: f.q,
    dueBefore: f.dueBefore,
    sourceRefPrefix: f.sourceRefPrefix,
    parentId: f.parentId,
    label: typeof f.label === "number" ? f.label : (f.label as string | undefined),
    projectId:
      f.project != null ? await resolveFilterId(db, "project", f.project, "project") : undefined,
    departmentId:
      f.department != null
        ? await resolveFilterId(db, "department", f.department, "department")
        : undefined,
    assigneeId:
      f.assignee != null ? await resolveFilterId(db, "person", f.assignee, "assignee") : undefined,
  };
  const where = buildWhere(params);
  if (!where) throw badRequest("filter resolves to no conditions");

  // resolve the SET fields (null = clear; name = find-or-create unless noCreate)
  const set: SQLiteUpdateSetSource<typeof tasks> = { updatedAt: NOW };
  const resolved: Record<string, number | null> = {};
  const resolveSet = async (
    kind: "project" | "department" | "person",
    v: Ref | null,
  ): Promise<number | null> => {
    if (v === null) return null;
    if (p.noCreate) return resolveFilterId(db, kind, v, kind);
    if (kind === "project") return resolveProject(db, v);
    if (kind === "department") return resolveDepartment(db, v);
    return resolvePerson(db, v);
  };
  if (p.set.project !== undefined) {
    set.projectId = await resolveSet("project", p.set.project);
    resolved.projectId = set.projectId as number | null;
  }
  if (p.set.department !== undefined) {
    set.departmentId = await resolveSet("department", p.set.department);
    resolved.departmentId = set.departmentId as number | null;
  }
  if (p.set.assignee !== undefined) {
    set.assigneeId = await resolveSet("person", p.set.assignee);
    resolved.assigneeId = set.assigneeId as number | null;
  }

  const matchedRows = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(where);
  const matched = matchedRows.length;

  if (dryRun)
    return { matched, sampleIds: matchedRows.slice(0, 10).map((r) => r.id), set: resolved, dryRun: true };

  await db.batch([
    db.update(tasks).set(set).where(where),
    db.insert(taskEvents).values(
      eventValues({
        taskId: null,
        eventType: "bulk_assigned",
        actor,
        payload: { filter: f, set: resolved, matched },
      }),
    ),
  ]);
  return { updated: matched, set: resolved };
}
