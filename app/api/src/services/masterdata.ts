import { and, eq, sql, count, asc, type SQL } from "drizzle-orm";
import {
  departments,
  people,
  projects,
  labels,
  tasks,
} from "../db/schema";
import { reserveHumanId } from "../lib/ids";
import { ApiError, badRequest, conflict, notFound } from "../lib/errors";
import type { DB } from "../lib/types";

/** A reference passed by name or id (PRD §6.2 — server resolves either). */
export type Ref = number | string | null | undefined;

const isId = (v: Ref): v is number =>
  typeof v === "number" && Number.isInteger(v) && v > 0;
const trimmed = (v: string) => v.trim();

/* ------------------------------------------------------------------ */
/* Resolve-or-create helpers (used by task create/update)              */
/* ------------------------------------------------------------------ */

async function ensureExists(
  db: DB,
  table: typeof departments | typeof people | typeof projects,
  id: number,
  label: string,
): Promise<number> {
  const row = await db
    .select({ id: table.id })
    .from(table)
    .where(eq(table.id, id))
    .limit(1);
  if (!row.length) throw notFound(label);
  return id;
}

export async function resolveDepartment(db: DB, v: Ref): Promise<number | null> {
  if (v == null || v === "") return null;
  if (isId(v)) return ensureExists(db, departments, v, "Department");
  const name = trimmed(String(v));
  if (!name) return null;
  const found = await db
    .select({ id: departments.id })
    .from(departments)
    .where(sql`lower(${departments.name}) = lower(${name})`)
    .limit(1);
  if (found.length) return found[0].id;
  try {
    const [row] = await db
      .insert(departments)
      .values({ name })
      .returning({ id: departments.id });
    return row.id;
  } catch (e) {
    return reselectOnRace(db, departments, name, e);
  }
}

/** D1 has no interactive transaction; on a unique-index race re-SELECT the row. */
async function reselectOnRace(
  db: DB,
  table: typeof departments | typeof people | typeof projects,
  name: string,
  e: unknown,
): Promise<number> {
  if (/unique/i.test(String((e as Error)?.message))) {
    const again = await db
      .select({ id: table.id })
      .from(table)
      .where(sql`lower(${table.name}) = lower(${name})`)
      .limit(1);
    if (again.length) return again[0].id;
  }
  throw e;
}

export async function resolvePerson(db: DB, v: Ref): Promise<number | null> {
  if (v == null || v === "") return null;
  if (isId(v)) return ensureExists(db, people, v, "Person");
  const name = trimmed(String(v));
  if (!name) return null;
  const found = await db
    .select({ id: people.id })
    .from(people)
    .where(sql`lower(${people.name}) = lower(${name})`)
    .limit(1);
  if (found.length) return found[0].id;
  try {
    const [row] = await db
      .insert(people)
      .values({ name })
      .returning({ id: people.id });
    return row.id;
  } catch (e) {
    return reselectOnRace(db, people, name, e);
  }
}

export async function resolveProject(db: DB, v: Ref): Promise<number | null> {
  if (v == null || v === "") return null;
  if (isId(v)) return ensureExists(db, projects, v, "Project");
  const name = trimmed(String(v));
  if (!name) return null;
  const found = await db
    .select({ id: projects.id })
    .from(projects)
    .where(sql`lower(${projects.name}) = lower(${name})`)
    .limit(1);
  if (found.length) return found[0].id;
  try {
    const humanId = await reserveHumanId(db, "PRJ", 3);
    const [row] = await db
      .insert(projects)
      .values({ name, humanId })
      .returning({ id: projects.id });
    return row.id;
  } catch (e) {
    return reselectOnRace(db, projects, name, e);
  }
}

/** Lookup an id by name WITHOUT creating (for read filters). null if absent. */
export async function lookupId(
  db: DB,
  kind: "project" | "person" | "department",
  v: Ref,
): Promise<number | null> {
  if (v == null || v === "") return null;
  if (isId(v)) return v;
  const name = trimmed(String(v));
  if (!name) return null;
  const table =
    kind === "project" ? projects : kind === "person" ? people : departments;
  const found = await db
    .select({ id: table.id })
    .from(table)
    .where(sql`lower(${table.name}) = lower(${name})`)
    .limit(1);
  return found.length ? found[0].id : null;
}

export type MasterKind = "person" | "project" | "department" | "label";

/**
 * Search EXISTING master data by name (lookup-only, never creates). Lets the
 * agent QC a person/project/department/label against the DB BEFORE referencing
 * it in a write, so a typo/variant reuses the right record instead of spawning
 * a duplicate. People include their department for disambiguation.
 */
export async function searchMaster(
  db: DB,
  kind: MasterKind,
  q?: string,
  limit = 25,
  personKind?: "internal" | "partner" | "role",
): Promise<
  Array<{ id: number; name: string; department?: string | null; kind?: string }>
> {
  const term = q?.trim();
  if (kind === "person") {
    const conds: SQL[] = [];
    if (term) conds.push(sql`lower(${people.name}) LIKE lower(${"%" + term + "%"})`);
    if (personKind) conds.push(eq(people.kind, personKind));
    let qb = db
      .select({
        id: people.id,
        name: people.name,
        kind: people.kind,
        department: departments.name,
      })
      .from(people)
      .leftJoin(departments, eq(departments.id, people.departmentId))
      .$dynamic();
    if (conds.length) qb = qb.where(conds.length === 1 ? conds[0] : and(...conds));
    return qb.orderBy(asc(people.name)).limit(limit);
  }
  const table =
    kind === "project" ? projects : kind === "department" ? departments : labels;
  let qb = db.select({ id: table.id, name: table.name }).from(table).$dynamic();
  if (term)
    qb = qb.where(sql`lower(${table.name}) LIKE lower(${"%" + term + "%"})`);
  return qb.orderBy(asc(table.name)).limit(limit);
}

/**
 * Resolve label names/ids → ids.
 * `create` (default true, used by the dashboard/owner path) find-or-creates by name.
 * Pass `create=false` for the agent/cron write path to LOCK labels to the existing
 * standardized vocabulary (see agent-config TAGS.md) — an unknown name is rejected
 * instead of silently minting a junk tag.
 */
export async function resolveLabels(
  db: DB,
  refs: Ref[],
  create = true,
): Promise<number[]> {
  const ids: number[] = [];
  for (const r of refs ?? []) {
    if (r == null || r === "") continue;
    if (isId(r)) {
      const ok = await db
        .select({ id: labels.id })
        .from(labels)
        .where(eq(labels.id, r))
        .limit(1);
      if (!ok.length) throw notFound("Label");
      ids.push(r);
      continue;
    }
    const name = trimmed(String(r));
    if (!name) continue;
    const found = await db
      .select({ id: labels.id })
      .from(labels)
      .where(sql`lower(${labels.name}) = lower(${name})`)
      .limit(1);
    if (found.length) {
      ids.push(found[0].id);
    } else if (create) {
      const [row] = await db
        .insert(labels)
        .values({ name })
        .returning({ id: labels.id });
      ids.push(row.id);
    } else {
      throw badRequest(
        `Nhãn "${name}" không thuộc bộ tag chuẩn — dùng find_master{kind:"label"} để chọn đúng 1 trong các nhãn có sẵn (xem TAGS.md).`,
      );
    }
  }
  return [...new Set(ids)];
}

/* ------------------------------------------------------------------ */
/* Departments CRUD                                                    */
/* ------------------------------------------------------------------ */

export const listDepartments = (db: DB) =>
  db.select().from(departments).orderBy(asc(departments.name));

export async function getDepartment(db: DB, id: number) {
  const [row] = await db
    .select()
    .from(departments)
    .where(eq(departments.id, id))
    .limit(1);
  if (!row) throw notFound("Department");
  return row;
}

export async function createDepartment(
  db: DB,
  input: { name: string; color?: string | null },
) {
  const [row] = await db
    .insert(departments)
    .values({ name: input.name.trim(), color: input.color ?? null })
    .returning();
  return row;
}

export async function updateDepartment(
  db: DB,
  id: number,
  patch: { name?: string; color?: string | null },
) {
  await getDepartment(db, id);
  const [row] = await db
    .update(departments)
    .set({
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.color !== undefined ? { color: patch.color } : {}),
    })
    .where(eq(departments.id, id))
    .returning();
  return row;
}

/* ------------------------------------------------------------------ */
/* People CRUD                                                         */
/* ------------------------------------------------------------------ */

export const listPeople = (db: DB) =>
  db.select().from(people).orderBy(asc(people.name));

export async function getPerson(db: DB, id: number) {
  const [row] = await db
    .select()
    .from(people)
    .where(eq(people.id, id))
    .limit(1);
  if (!row) throw notFound("Person");
  return row;
}

export type PersonKind = "internal" | "partner" | "role";

export async function createPerson(
  db: DB,
  input: {
    name: string;
    kind?: PersonKind;
    departmentId?: number | null;
    telegramChatId?: string | null;
    isActive?: boolean;
  },
) {
  if (input.departmentId != null)
    await resolveDepartment(db, input.departmentId);
  const [row] = await db
    .insert(people)
    .values({
      name: input.name.trim(),
      kind: input.kind ?? "internal",
      departmentId: input.departmentId ?? null,
      telegramChatId: input.telegramChatId ?? null,
      isActive: input.isActive === false ? 0 : 1,
    })
    .returning();
  return row;
}

export async function updatePerson(
  db: DB,
  id: number,
  patch: {
    name?: string;
    kind?: PersonKind;
    departmentId?: number | null;
    telegramChatId?: string | null;
    isActive?: boolean;
  },
) {
  await getPerson(db, id);
  if (patch.departmentId != null)
    await resolveDepartment(db, patch.departmentId);
  const [row] = await db
    .update(people)
    .set({
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
      ...(patch.departmentId !== undefined
        ? { departmentId: patch.departmentId }
        : {}),
      ...(patch.telegramChatId !== undefined
        ? { telegramChatId: patch.telegramChatId }
        : {}),
      ...(patch.isActive !== undefined
        ? { isActive: patch.isActive ? 1 : 0 }
        : {}),
    })
    .where(eq(people.id, id))
    .returning();
  return row;
}

/* ------------------------------------------------------------------ */
/* Projects CRUD                                                       */
/* ------------------------------------------------------------------ */

export const listProjects = (db: DB) =>
  db.select().from(projects).orderBy(asc(projects.name));

export async function getProject(db: DB, id: number) {
  const [row] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, id))
    .limit(1);
  if (!row) throw notFound("Project");
  return row;
}

const PROJECT_STATUSES = ["active", "on_hold", "done", "archived"] as const;
const PROJECT_COLOR_NAMES = [
  "blue",
  "green",
  "purple",
  "orange",
  "pink",
  "indigo",
  "yellow",
  "red",
  "brown",
  "gray",
] as const;

const hashString = (seed: string) => {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const defaultProjectColor = (seed: string) =>
  PROJECT_COLOR_NAMES[hashString(seed) % PROJECT_COLOR_NAMES.length];

const normalizeProjectShortName = (shortName: unknown, fallbackName: string) => {
  const value = typeof shortName === "string" ? shortName.trim() : "";
  return value || fallbackName.trim();
};

const normalizeProjectColor = (color: unknown, seed: string) => {
  const value = typeof color === "string" ? color.trim() : "";
  return value || defaultProjectColor(seed);
};

export async function createProject(
  db: DB,
  input: {
    name: string;
    shortName?: string | null;
    description?: string | null;
    departmentId?: number | null;
    ownerId?: number | null;
    status?: string;
    color?: string | null;
    startDate?: string | null;
    dueDate?: string | null;
  },
) {
  if (input.status && !PROJECT_STATUSES.includes(input.status as never))
    throw badRequest(`Invalid project status: ${input.status}`);
  if (input.departmentId != null)
    await resolveDepartment(db, input.departmentId);
  if (input.ownerId != null) await resolvePerson(db, input.ownerId);
  const humanId = await reserveHumanId(db, "PRJ", 3);
  const [row] = await db
    .insert(projects)
    .values({
      humanId,
      name: input.name.trim(),
      shortName: normalizeProjectShortName(input.shortName, input.name),
      description: input.description ?? null,
      departmentId: input.departmentId ?? null,
      ownerId: input.ownerId ?? null,
      status: input.status ?? "active",
      color: normalizeProjectColor(input.color, `${humanId}:${input.name}`),
      startDate: input.startDate ?? null,
      dueDate: input.dueDate ?? null,
    })
    .returning();
  return row;
}

export async function updateProject(
  db: DB,
  id: number,
  patch: Record<string, unknown>,
) {
  const current = await getProject(db, id);
  if (
    patch.status !== undefined &&
    !PROJECT_STATUSES.includes(patch.status as never)
  )
    throw badRequest(`Invalid project status: ${String(patch.status)}`);
  if (patch.departmentId != null)
    await resolveDepartment(db, patch.departmentId as number);
  if (patch.ownerId != null) await resolvePerson(db, patch.ownerId as number);
  const [row] = await db
    .update(projects)
    .set({
      updatedAt: sql`(datetime('now'))`,
      ...(patch.name !== undefined ? { name: String(patch.name).trim() } : {}),
      ...(patch.shortName !== undefined
        ? {
            shortName: normalizeProjectShortName(
              patch.shortName,
              String(patch.name ?? current.name),
            ),
          }
        : {}),
      ...(patch.description !== undefined
        ? { description: patch.description as string | null }
        : {}),
      ...(patch.departmentId !== undefined
        ? { departmentId: patch.departmentId as number | null }
        : {}),
      ...(patch.ownerId !== undefined
        ? { ownerId: patch.ownerId as number | null }
        : {}),
      ...(patch.status !== undefined ? { status: patch.status as string } : {}),
      ...(patch.color !== undefined
        ? {
            color: normalizeProjectColor(
              patch.color,
              `${current.humanId ?? current.id}:${patch.name ?? current.name}`,
            ),
          }
        : {}),
      ...(patch.startDate !== undefined
        ? { startDate: patch.startDate as string | null }
        : {}),
      ...(patch.dueDate !== undefined
        ? { dueDate: patch.dueDate as string | null }
        : {}),
    })
    .where(eq(projects.id, id))
    .returning();
  return row;
}

/* ------------------------------------------------------------------ */
/* Labels CRUD                                                         */
/* ------------------------------------------------------------------ */

export const listLabels = (db: DB) =>
  db.select().from(labels).orderBy(asc(labels.name));

export async function getLabel(db: DB, id: number) {
  const [row] = await db.select().from(labels).where(eq(labels.id, id)).limit(1);
  if (!row) throw notFound("Label");
  return row;
}

export async function createLabel(
  db: DB,
  input: { name: string; color?: string },
) {
  const name = input.name.trim();
  const dup = await db
    .select({ id: labels.id })
    .from(labels)
    .where(sql`lower(${labels.name}) = lower(${name})`)
    .limit(1);
  if (dup.length) throw conflict(`Label "${name}" already exists`);
  const [row] = await db
    .insert(labels)
    .values({ name, color: input.color ?? "gray" })
    .returning();
  return row;
}

export async function updateLabel(
  db: DB,
  id: number,
  patch: { name?: string; color?: string },
) {
  await getLabel(db, id);
  const [row] = await db
    .update(labels)
    .set({
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.color !== undefined ? { color: patch.color } : {}),
    })
    .where(eq(labels.id, id))
    .returning();
  return row;
}

/** Resolve a master ref (id or name) → id WITHOUT creating. null if absent.
 *  Extends lookupId to also cover labels. */
export async function resolveMasterId(
  db: DB,
  kind: MasterKind,
  v: Ref,
): Promise<number | null> {
  if (kind !== "label") return lookupId(db, kind, v);
  if (v == null || v === "") return null;
  if (isId(v)) {
    const [r] = await db.select({ id: labels.id }).from(labels).where(eq(labels.id, v)).limit(1);
    return r?.id ?? null;
  }
  const name = trimmed(String(v));
  if (!name) return null;
  const [r] = await db
    .select({ id: labels.id })
    .from(labels)
    .where(sql`lower(${labels.name}) = lower(${name})`)
    .limit(1);
  return r?.id ?? null;
}

/**
 * Update an existing master record (rename / re-assign / re-color) — the agent
 * uses this to FIX master data instead of leaving duplicates/typos. Resolves
 * department/owner refs by name or id. Per-kind fields:
 *  - person: name, department, telegramChatId, isActive
 *  - project: name, status, department, owner, color, description
 *  - department: name, color
 *  - label: name, color
 */
export async function updateMaster(
  db: DB,
  kind: MasterKind,
  id: number,
  patch: {
    name?: string;
    kind?: PersonKind;
    department?: Ref;
    owner?: Ref;
    status?: string;
    color?: string | null;
    description?: string | null;
    telegramChatId?: string | null;
    isActive?: boolean;
  },
) {
  if (kind === "person")
    return updatePerson(db, id, {
      name: patch.name,
      kind: patch.kind,
      departmentId:
        patch.department !== undefined ? await resolveDepartment(db, patch.department) : undefined,
      telegramChatId: patch.telegramChatId,
      isActive: patch.isActive,
    });
  if (kind === "department")
    return updateDepartment(db, id, { name: patch.name, color: patch.color });
  if (kind === "label")
    return updateLabel(db, id, { name: patch.name, color: patch.color ?? undefined });
  // project
  return updateProject(db, id, {
    name: patch.name,
    status: patch.status,
    description: patch.description,
    color: patch.color,
    departmentId:
      patch.department !== undefined ? await resolveDepartment(db, patch.department) : undefined,
    ownerId: patch.owner !== undefined ? await resolvePerson(db, patch.owner) : undefined,
  });
}

/* ------------------------------------------------------------------ */
/* Generic delete with reference guard                                 */
/* ------------------------------------------------------------------ */

type DeletableEntity = "department" | "person" | "project" | "label";

const refColumn = {
  department: tasks.departmentId,
  person: tasks.assigneeId,
  project: tasks.projectId,
} as const;

const tableOf = { department: departments, person: people, project: projects };

/**
 * Delete master data. For department/person/project: blocked (409) when tasks
 * still reference it, unless force=true (FK ON DELETE SET NULL then nulls them).
 * Labels: always safe (task_labels cascade-deletes).
 */
export async function deleteMaster(
  db: DB,
  entity: DeletableEntity,
  id: number,
  force = false,
): Promise<void> {
  if (entity === "label") {
    await getLabel(db, id);
    await db.delete(labels).where(eq(labels.id, id));
    return;
  }
  const table = tableOf[entity];
  const [exists] = await db
    .select({ id: table.id })
    .from(table)
    .where(eq(table.id, id))
    .limit(1);
  if (!exists) throw notFound(entity[0].toUpperCase() + entity.slice(1));

  const col = refColumn[entity];
  const [{ n }] = await db
    .select({ n: count() })
    .from(tasks)
    .where(eq(col, id));
  if (n > 0 && !force)
    throw new ApiError(
      409,
      `${entity} is referenced by ${n} task(s); pass force=true to detach and delete`,
      { referencedBy: n },
    );
  await db.delete(table).where(eq(table.id, id));
}
