import { z } from "zod";

/** A reference accepted by name (string) or id (positive int) — server resolves. */
export const refSchema = z.union([z.number().int().positive(), z.string().min(1)]);
const refNullable = refSchema.nullable().optional();

export const statusEnum = z.enum([
  "not_started",
  "in_progress",
  "done",
  "cancelled",
]);
export const priorityEnum = z.enum(["none", "low", "medium", "high", "urgent"]);
export const sourceEnum = z.enum(["manual", "agent", "cron", "import"]);

const isoString = z.string().min(1);

/* ----------------------------- Tasks ----------------------------- */

export const createTaskSchema = z.object({
  title: z.string().min(1, "title is required").max(1000),
  description: z.string().nullable().optional(),
  status: statusEnum.optional(),
  statusLabel: z.string().nullable().optional(),
  priority: priorityEnum.optional(),
  project: refNullable,
  department: refNullable,
  assignee: refNullable,
  labels: z.array(refSchema).optional(),
  parentTaskId: z.number().int().positive().nullable().optional(),
  startAt: isoString.nullable().optional(),
  dueAt: isoString.nullable().optional(),
  dueText: z.string().nullable().optional(),
  ownerRaw: z.string().nullable().optional(),
  sortOrder: z.number().int().optional(),
  source: sourceEnum.optional(),
  sourceRef: z.string().nullable().optional(),
  idempotencyKey: z.string().min(1).max(255).nullable().optional(),
  completedAt: isoString.nullable().optional(),
});

export const updateTaskSchema = z
  .object({
    title: z.string().min(1).max(1000).optional(),
    description: z.string().nullable().optional(),
    status: statusEnum.optional(),
    statusLabel: z.string().nullable().optional(),
    priority: priorityEnum.optional(),
    project: refNullable,
    department: refNullable,
    assignee: refNullable,
    labels: z.array(refSchema).optional(),
    // null = promote to top-level (no parent); a positive id = (re)parent.
    // Single-level + cycle guards enforced in services/tasks.ts updateTask.
    parentTaskId: z.number().int().positive().nullable().optional(),
    startAt: isoString.nullable().optional(),
    dueAt: isoString.nullable().optional(),
    dueText: z.string().nullable().optional(),
    sortOrder: z.number().int().optional(),
    nextReminderAt: isoString.nullable().optional(),
    reminderCount: z.number().int().min(0).optional(),
  })
  .refine((o) => Object.keys(o).length > 0, {
    message: "empty patch — provide at least one field",
  });

export const subtasksSchema = z.object({
  subjects: z.array(z.string().min(1)).min(1).max(50),
});

// Batch manual-order rewrite (drag-to-reorder). sortOrder is INTEGER only —
// the client never sends a fractional midpoint (see app/web/lib/dnd-helpers).
export const reorderSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.number().int().positive(),
        sortOrder: z.number().int(),
      }),
    )
    .min(1)
    .max(500),
});

export const cancelSchema = z
  .object({ reason: z.string().max(2000).optional() })
  .optional();

export const checklistSchema = z.object({
  items: z.array(z.string().min(1)).min(1).max(100),
});

export const checklistPatchSchema = z
  .object({
    done: z.boolean().optional(),
    text: z.string().min(1).optional(),
  })
  .refine((o) => Object.keys(o).length > 0, {
    message: "provide done and/or text",
  });

/* --------------------------- Comments ---------------------------- */

// A task note. `body` is trimmed at the service boundary; min(1) rejects a
// whitespace-only post after trim (see services/tasks.ts addComment).
export const commentCreateSchema = z.object({
  body: z.string().min(1, "comment is required").max(5000),
  visibility: z.enum(["owner", "shared"]).default("owner"),
  kind: z.enum(["comment", "blocker"]).default("comment"),
});

export const commentPatchSchema = z.object({
  body: z.string().min(1, "comment is required").max(5000),
});

/* -------------------------- Master data -------------------------- */

export const createDepartmentSchema = z.object({
  name: z.string().min(1).max(200),
  color: z.string().max(40).nullable().optional(),
});
export const updateDepartmentSchema = createDepartmentSchema.partial().refine(
  (o) => Object.keys(o).length > 0,
  { message: "empty patch" },
);

export const personKindEnum = z.enum(["internal", "partner", "role"]);
export const createPersonSchema = z.object({
  name: z.string().min(1).max(200),
  kind: personKindEnum.optional(), // internal | partner (external) | role
  departmentId: z.number().int().positive().nullable().optional(),
  telegramChatId: z.string().max(100).nullable().optional(),
  isActive: z.boolean().optional(),
});
export const updatePersonSchema = createPersonSchema.partial().refine(
  (o) => Object.keys(o).length > 0,
  { message: "empty patch" },
);

export const createProjectSchema = z.object({
  name: z.string().min(1).max(300),
  shortName: z.string().max(80).nullable().optional(),
  description: z.string().nullable().optional(),
  departmentId: z.number().int().positive().nullable().optional(),
  ownerId: z.number().int().positive().nullable().optional(),
  status: z.enum(["active", "on_hold", "done", "archived"]).optional(),
  color: z.string().max(40).nullable().optional(),
  startDate: isoString.nullable().optional(),
  dueDate: isoString.nullable().optional(),
});
export const updateProjectSchema = createProjectSchema.partial().refine(
  (o) => Object.keys(o).length > 0,
  { message: "empty patch" },
);

export const createLabelSchema = z.object({
  name: z.string().min(1).max(100),
  color: z.string().max(40).optional(),
});
export const updateLabelSchema = createLabelSchema.partial().refine(
  (o) => Object.keys(o).length > 0,
  { message: "empty patch" },
);

/* --------------------------- Settings ---------------------------- */

// keys constrained to a safe identifier shape; values capped (a null deletes).
const settingKey = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,63}$/, "invalid setting key");
export const settingsPatchSchema = z
  .record(settingKey, z.string().max(8000).nullable())
  .refine((o) => Object.keys(o).length > 0, { message: "empty settings" });

/* -------------------------- Admin (merge) ------------------------ */

export const mergeSchema = z.object({
  entity: z.enum(["person", "department", "project", "label"]),
  from: refSchema, // id or name of the entity to merge AWAY (deleted)
  to: refSchema, // id or name of the entity to keep
  dryRun: z.boolean().optional(), // default true at the route
});

const bulkFilterSchema = z
  .object({
    status: z.string().optional(),
    project: refSchema.optional(),
    department: refSchema.optional(),
    assignee: refSchema.optional(),
    label: refSchema.optional(),
    q: z.string().optional(),
    dueBefore: isoString.optional(),
    sourceRefPrefix: z.string().optional(),
    parentId: z.number().int().positive().optional(),
  })
  .refine((o) => Object.values(o).some((v) => v !== undefined), {
    message: "filter must have at least one field",
  });

const bulkSetSchema = z
  .object({
    project: refSchema.nullable().optional(), // null = clear (set to NULL)
    department: refSchema.nullable().optional(),
    assignee: refSchema.nullable().optional(),
  })
  .refine(
    (o) =>
      o.project !== undefined ||
      o.department !== undefined ||
      o.assignee !== undefined,
    { message: "set must change at least one of project/department/assignee" },
  );

export const bulkAssignSchema = z.object({
  filter: bulkFilterSchema,
  set: bulkSetSchema,
  noCreate: z.boolean().optional(), // if true, set-by-name must already exist
  dryRun: z.boolean().optional(),
});

/* ----------------------------- MCP ------------------------------- */

export const mcpRequestSchema = z.object({
  jsonrpc: z.literal("2.0").optional(),
  id: z.union([z.string(), z.number()]).nullable().optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});


export type CreateTaskBody = z.infer<typeof createTaskSchema>;
export type UpdateTaskBody = z.infer<typeof updateTaskSchema>;
