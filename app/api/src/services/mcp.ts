import { eq } from "drizzle-orm";
import { z } from "zod";
import { tasks } from "../db/schema";
import { badRequest, notFound } from "../lib/errors";
import { clampLimit } from "../lib/response";
import type { Actor, DB } from "../lib/types";
import {
  createTask,
  updateTask,
  addSubtasks,
  completeTask,
  cancelTask,
  addChecklist,
  reorderTasks,
  listTasks,
  getNextTask,
} from "./tasks";
import {
  lookupId,
  searchMaster,
  resolveMasterId,
  updateMaster,
  type MasterKind,
} from "./masterdata";
import { mergeEntity } from "./admin";
import type { TaskView } from "./task-view";
import { priorityEnum, statusEnum, refSchema } from "../validators/schemas";

// Zod schemas for each tool's arguments — PRD §7 ("Zod validate") so the MCP
// surface shares the REST validation contract. .passthrough() tolerates extras.
const argSchemas = {
  create_task: z
    .object({
      title: z.string().min(1).max(1000),
      description: z.string().optional(),
      due_at: z.string().optional(),
      start_at: z.string().optional(),
      priority: priorityEnum.optional(),
      project: refSchema.optional(),
      department: refSchema.optional(),
      assignee: refSchema.optional(),
      labels: z.array(refSchema).optional(),
      idempotency_key: z.string().min(1).max(255).optional(),
    })
    .passthrough(),
  update_task: z
    .object({
      task_id: refSchema,
      status: statusEnum.optional(),
      title: z.string().min(1).max(1000).optional(),
      description: z.string().optional(),
      due_at: z.string().optional(),
      priority: priorityEnum.optional(),
      project: refSchema.optional(),
      assignee: refSchema.optional(),
      labels: z.array(refSchema).optional(),
      // null/0 = promote to top-level; a ref (id|human_id) = (re)parent.
      // literal 0 is allowed here even though refSchema requires a positive id.
      parent_id: z.union([refSchema, z.literal(0)]).nullable().optional(),
      force: z.boolean().optional(),
    })
    .passthrough(),
  reorder_tasks: z
    .object({
      items: z
        .array(z.object({ task_id: refSchema, sort_order: z.number().int() }))
        .min(1)
        .max(500),
    })
    .passthrough(),
  add_subtask: z
    .object({
      parent_id: refSchema,
      subjects: z.array(z.string().min(1)).min(1).max(50),
    })
    .passthrough(),
  complete_task: z
    .object({ task_id: refSchema, force: z.boolean().optional() })
    .passthrough(),
  cancel_task: z
    .object({ task_id: refSchema, reason: z.string().max(2000).optional() })
    .passthrough(),
  add_checklist: z
    .object({
      task_id: refSchema,
      items: z.array(z.string().min(1)).min(1).max(100),
    })
    .passthrough(),
  list_tasks: z
    .object({
      status: z.string().optional(),
      project: refSchema.optional(),
      assignee: refSchema.optional(),
      department: refSchema.optional(),
      due_before: z.string().optional(),
      label: refSchema.optional(),
      limit: z.number().optional(),
    })
    .passthrough(),
  get_next_task: z.object({ assignee: refSchema.optional() }).passthrough(),
  find_master: z
    .object({
      kind: z.enum(["person", "project", "department", "label"]),
      q: z.string().optional(),
      person_kind: z.enum(["internal", "partner", "role"]).optional(),
      limit: z.number().optional(),
    })
    .passthrough(),
  update_master: z
    .object({
      kind: z.enum(["person", "project", "department", "label"]),
      target: refSchema,
      name: z.string().min(1).optional(),
      person_kind: z.enum(["internal", "partner", "role"]).optional(),
      department: refSchema.optional(),
      owner: refSchema.optional(),
      status: z.string().optional(),
      color: z.string().optional(),
      description: z.string().optional(),
      is_active: z.boolean().optional(),
    })
    .passthrough(),
  merge_master: z
    .object({
      kind: z.enum(["person", "project", "department", "label"]),
      from: refSchema,
      to: refSchema,
      dry_run: z.boolean().optional(),
    })
    .passthrough(),
} as const;

/**
 * Thin MCP tool layer (PRD §6.2) over the same services the REST API uses —
 * single write-boundary. Tools are keyed by task_id or human_id (server-issued).
 */

type Args = Record<string, unknown>;
const str = (v: unknown) => (v == null ? undefined : String(v));
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

async function resolveTaskId(db: DB, ref: unknown): Promise<number> {
  if (ref == null) throw badRequest("task_id is required");
  if (typeof ref === "number" && Number.isInteger(ref)) return ref;
  const s = String(ref).trim();
  if (/^\d+$/.test(s)) return Number(s);
  const [row] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(eq(tasks.humanId, s))
    .limit(1);
  if (!row) throw notFound(`Task ${s}`);
  return row.id;
}

const slim = (t: TaskView) => ({
  id: t.id,
  human_id: t.humanId,
  title: t.title,
  status_category: t.statusCategory,
  priority: t.priority,
  due_at: t.dueAt,
  project_name: t.projectName ?? null,
  assignee_name: t.assigneeName ?? null,
});

export type McpTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  handler: (db: DB, actor: Actor, args: Args) => Promise<unknown>;
};

const obj = (
  properties: Record<string, unknown>,
  required: string[] = [],
) => ({ type: "object", properties, required, additionalProperties: true });

export const TOOLS: McpTool[] = [
  {
    name: "create_task",
    description:
      "Create a task. Returns the server-issued id + human_id. project/department/assignee accept a name or id. Agent writes must include exactly one impact label: Revenue, Profit, or Operations.",
    inputSchema: obj(
      {
        title: { type: "string" },
        description: { type: "string" },
        due_at: { type: "string", description: "ISO datetime" },
        start_at: { type: "string" },
        priority: {
          type: "string",
          enum: ["none", "low", "medium", "high", "urgent"],
        },
        project: { type: ["string", "number"] },
        department: { type: ["string", "number"] },
        assignee: { type: ["string", "number"] },
        labels: {
          type: "array",
          items: { type: ["string", "number"] },
          description:
            "Required for agent writes; include exactly one impact label: Revenue, Profit, or Operations.",
        },
        idempotency_key: { type: "string" },
      },
      ["title"],
    ),
    handler: async (db, actor, a) => {
      const { task, reused } = await createTask(db, actor, {
        title: String(a.title ?? ""),
        description: str(a.description),
        dueAt: str(a.due_at),
        startAt: str(a.start_at),
        priority: str(a.priority),
        project: a.project as never,
        department: a.department as never,
        assignee: a.assignee as never,
        labels: a.labels as never,
        idempotencyKey: str(a.idempotency_key),
        source: "agent",
      });
      return {
        id: task.id,
        human_id: task.humanId,
        status_category: task.statusCategory,
        title: task.title,
        reused,
      };
    },
  },
  {
    name: "update_task",
    description:
      "Patch a task by id/human_id (only provided fields change). If an agent provides labels, they must include exactly one impact label: Revenue, Profit, or Operations.",
    inputSchema: obj(
      {
        task_id: { type: ["string", "number"] },
        status: {
          type: "string",
          enum: ["not_started", "in_progress", "done", "cancelled"],
        },
        title: { type: "string" },
        description: { type: "string" },
        due_at: { type: "string" },
        priority: { type: "string" },
        project: { type: ["string", "number"] },
        assignee: { type: ["string", "number"] },
        labels: {
          type: "array",
          description:
            "When provided by an agent, include exactly one impact label: Revenue, Profit, or Operations.",
        },
        parent_id: {
          type: ["string", "number", "null"],
          description: "null/0 = promote to top-level; ref = (re)parent under it",
        },
        force: {
          type: "boolean",
          description: "override §5.2 open-children guard when status→done",
        },
      },
      ["task_id"],
    ),
    handler: async (db, actor, a) => {
      const id = await resolveTaskId(db, a.task_id);
      // parent_id: undefined → unchanged; null/0 → promote; ref → resolve to id
      let parentTaskId: number | null | undefined;
      if (a.parent_id !== undefined)
        parentTaskId =
          a.parent_id === null || a.parent_id === 0 || a.parent_id === "0"
            ? null
            : await resolveTaskId(db, a.parent_id);
      const t = await updateTask(db, actor, id, {
        status: str(a.status),
        title: str(a.title),
        description: str(a.description),
        dueAt: str(a.due_at),
        priority: str(a.priority),
        project: a.project as never,
        assignee: a.assignee as never,
        labels: a.labels as never,
        parentTaskId,
      }, { force: a.force === true });
      return slim(t);
    },
  },
  {
    name: "add_subtask",
    description: "Add one or more subtasks under a parent task.",
    inputSchema: obj(
      {
        parent_id: { type: ["string", "number"] },
        subjects: { type: "array", items: { type: "string" } },
      },
      ["parent_id", "subjects"],
    ),
    handler: async (db, actor, a) => {
      const parentId = await resolveTaskId(db, a.parent_id);
      const rows = await addSubtasks(
        db,
        actor,
        parentId,
        arr(a.subjects).map(String),
      );
      return rows.map((r) => ({ id: r.id, human_id: r.humanId, title: r.title }));
    },
  },
  {
    name: "complete_task",
    description: "Mark a task done (sets completed_at).",
    inputSchema: obj(
      {
        task_id: { type: ["string", "number"] },
        force: {
          type: "boolean",
          description: "override §5.2 guard (complete a parent with open children)",
        },
      },
      ["task_id"],
    ),
    handler: async (db, actor, a) => {
      const id = await resolveTaskId(db, a.task_id);
      const t = await completeTask(db, actor, id, a.force === true);
      return { id: t.id, human_id: t.humanId, completed_at: t.completedAt };
    },
  },
  {
    name: "cancel_task",
    description: "Soft-cancel a task (status=cancelled, not deleted).",
    inputSchema: obj(
      { task_id: { type: ["string", "number"] }, reason: { type: "string" } },
      ["task_id"],
    ),
    handler: async (db, actor, a) => {
      const id = await resolveTaskId(db, a.task_id);
      const t = await cancelTask(db, actor, id, str(a.reason));
      return { id: t.id, human_id: t.humanId };
    },
  },
  {
    name: "add_checklist",
    description: "Add lightweight checklist items to a task.",
    inputSchema: obj(
      {
        task_id: { type: ["string", "number"] },
        items: { type: "array", items: { type: "string" } },
      },
      ["task_id", "items"],
    ),
    handler: async (db, _actor, a) => {
      const id = await resolveTaskId(db, a.task_id);
      const rows = await addChecklist(db, id, arr(a.items).map(String));
      return rows.map((r) => ({ id: r.id, text: r.text }));
    },
  },
  {
    name: "list_tasks",
    description:
      "List tasks. Filters: status, project, assignee, department (name or id), due_before, label, limit.",
    inputSchema: obj({
      status: { type: "string" },
      project: { type: ["string", "number"] },
      assignee: { type: ["string", "number"] },
      department: { type: ["string", "number"] },
      due_before: { type: "string" },
      label: { type: ["string", "number"] },
      limit: { type: "number" },
    }),
    handler: async (db, _actor, a) => {
      const [projectId, assigneeId, departmentId] = await Promise.all([
        a.project != null ? lookupId(db, "project", a.project as never) : null,
        a.assignee != null ? lookupId(db, "person", a.assignee as never) : null,
        a.department != null
          ? lookupId(db, "department", a.department as never)
          : null,
      ]);
      const { rows, total } = await listTasks(db, {
        status: str(a.status),
        // a name that resolves to nothing -> id 0 -> matches no rows
        projectId: a.project != null ? (projectId ?? 0) : undefined,
        assigneeId: a.assignee != null ? (assigneeId ?? 0) : undefined,
        departmentId: a.department != null ? (departmentId ?? 0) : undefined,
        dueBefore: str(a.due_before),
        label:
          typeof a.label === "number"
            ? a.label
            : (str(a.label) as string | undefined),
        limit: clampLimit(a.limit, 50),
      });
      return { total, rows: rows.map(slim) };
    },
  },
  {
    name: "get_next_task",
    description: "Get the highest-priority unfinished task (optionally per assignee).",
    inputSchema: obj({ assignee: { type: ["string", "number"] } }),
    handler: async (db, _actor, a) => {
      const assigneeId =
        a.assignee != null ? await lookupId(db, "person", a.assignee as never) : null;
      const t = await getNextTask(db, assigneeId ?? undefined);
      return t ? slim(t) : null;
    },
  },
  {
    name: "reorder_tasks",
    description:
      "Batch-set manual order. items: [{task_id, sort_order}]. Lower sort_order sorts first.",
    inputSchema: obj(
      {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              task_id: { type: ["string", "number"] },
              sort_order: { type: "number" },
            },
            required: ["task_id", "sort_order"],
          },
        },
      },
      ["items"],
    ),
    handler: async (db, actor, a) => {
      const raw = arr(a.items) as { task_id: unknown; sort_order: unknown }[];
      const items = await Promise.all(
        raw.map(async (it) => ({
          id: await resolveTaskId(db, it.task_id),
          sortOrder: Number(it.sort_order),
        })),
      );
      return reorderTasks(db, actor, items);
    },
  },
  {
    name: "find_master",
    description:
      "Search EXISTING master data (kind = person|project|department|label) by name BEFORE referencing it in create_task/update_task. Reuse the right record, AVOID duplicates. People include their department + `kind` (internal | partner = external | role). Filter people by `person_kind` (e.g. person_kind:'partner', omit q to list ALL partners). Empty result ⇒ the name is new — confirm before creating.",
    inputSchema: obj(
      {
        kind: {
          type: "string",
          enum: ["person", "project", "department", "label"],
        },
        q: { type: "string", description: "name substring (omit to list all)" },
        person_kind: {
          type: "string",
          enum: ["internal", "partner", "role"],
          description: "filter people by type (partner = external)",
        },
        limit: { type: "number" },
      },
      ["kind"],
    ),
    handler: async (db, _actor, a) => {
      const rows = await searchMaster(
        db,
        a.kind as MasterKind,
        str(a.q),
        clampLimit(a.limit, 25),
        a.person_kind as "internal" | "partner" | "role" | undefined,
      );
      return { kind: a.kind, count: rows.length, rows };
    },
  },
  {
    name: "update_master",
    description:
      "Update an EXISTING master record (kind = person|project|department|label) — rename / re-assign department / set person `person_kind` (internal|partner|role) / change project status·owner / re-color. Use after find_master to FIX data. `target` = id or name; provide at least one field. Fields: name; person→department,person_kind,is_active; project→department,owner,status,description,color; department/label→color.",
    inputSchema: obj(
      {
        kind: { type: "string", enum: ["person", "project", "department", "label"] },
        target: { type: ["string", "number"], description: "id or name of the record" },
        name: { type: "string" },
        person_kind: {
          type: "string",
          enum: ["internal", "partner", "role"],
          description: "person type (partner = external)",
        },
        department: { type: ["string", "number"] },
        owner: { type: ["string", "number"] },
        status: { type: "string" },
        color: { type: "string" },
        description: { type: "string" },
        is_active: { type: "boolean" },
      },
      ["kind", "target"],
    ),
    handler: async (db, _actor, a) => {
      const hasField = [
        a.name,
        a.person_kind,
        a.department,
        a.owner,
        a.status,
        a.color,
        a.description,
        a.is_active,
      ].some((v) => v !== undefined);
      if (!hasField)
        throw badRequest("update_master: cung cấp ít nhất 1 field để đổi (name/person_kind/department/…)");
      const id = await resolveMasterId(db, a.kind as MasterKind, a.target as never);
      if (id == null) throw notFound(`${a.kind} "${String(a.target)}"`);
      const row = await updateMaster(db, a.kind as MasterKind, id, {
        name: str(a.name),
        kind: a.person_kind as "internal" | "partner" | "role" | undefined,
        department: a.department as never,
        owner: a.owner as never,
        status: str(a.status),
        color: str(a.color),
        description: str(a.description),
        isActive: a.is_active as boolean | undefined,
      });
      return { kind: a.kind, id, updated: row };
    },
  },
  {
    name: "merge_master",
    description:
      "Merge a DUPLICATE master record into another (kind = person|project|department|label): re-points every task from `from` to `to`, then deletes `from`. Label merge also dedupes task label links. Use to dedupe (e.g. 'nta' → 'NTA7'). dry_run defaults TRUE (returns affected count, changes nothing) — pass dry_run:false to apply. Confirm with the user before applying.",
    inputSchema: obj(
      {
        kind: { type: "string", enum: ["person", "project", "department", "label"] },
        from: { type: ["string", "number"], description: "duplicate to merge away (deleted)" },
        to: { type: ["string", "number"], description: "record to keep" },
        dry_run: { type: "boolean", description: "default true; false = apply" },
      },
      ["kind", "from", "to"],
    ),
    handler: async (db, actor, a) =>
      mergeEntity(db, actor, {
        entity: a.kind as "person" | "project" | "department" | "label",
        from: a.from as never,
        to: a.to as never,
        dryRun: a.dry_run as boolean | undefined,
      }),
  },
];

const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

export function listToolDefs() {
  return TOOLS.map(({ name, description, inputSchema }) => ({
    name,
    description,
    inputSchema,
  }));
}

export async function callTool(
  db: DB,
  actor: Actor,
  name: string,
  args: Args,
): Promise<unknown> {
  const tool = TOOL_MAP.get(name);
  if (!tool) throw badRequest(`Unknown tool: ${name}`);
  const schema = argSchemas[name as keyof typeof argSchemas];
  const parsed = schema.safeParse(args ?? {});
  if (!parsed.success)
    throw badRequest(`Invalid arguments for ${name}`, parsed.error.issues);
  return await tool.handler(db, actor, parsed.data as Args);
}
