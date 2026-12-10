import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { createMiddleware } from "hono/factory";
import type { AppContext } from "../lib/types";
import { ok, created, list } from "../lib/response";
import { badRequest } from "../lib/errors";
import { requireOwner } from "../lib/auth";
import * as md from "../services/masterdata";
import {
  createDepartmentSchema,
  updateDepartmentSchema,
  createPersonSchema,
  updatePersonSchema,
  createProjectSchema,
  updateProjectSchema,
  createLabelSchema,
  updateLabelSchema,
} from "../validators/schemas";

// reads allowed for owner + agent; writes (POST/PATCH/DELETE) owner-only (PRD §6.3)
const ownerWrites = createMiddleware<AppContext>((c, next) =>
  c.req.method === "GET" ? next() : requireOwner(c, next),
);

const idParam = (raw: string): number => {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`Invalid id: ${raw}`);
  return n;
};
const isForce = (c: { req: { query: (k: string) => string | undefined } }) =>
  c.req.query("force") === "true" || c.req.query("force") === "1";

/* --------------------------- Departments ------------------------- */
export const departmentsRoute = new Hono<AppContext>();
departmentsRoute.use("*", ownerWrites);
departmentsRoute.get("/", async (c) => {
  const rows = await md.listDepartments(c.var.db);
  return list(c, rows, rows.length, 500, 0);
});
departmentsRoute.get("/:id", async (c) =>
  ok(c, await md.getDepartment(c.var.db, idParam(c.req.param("id")))),
);
departmentsRoute.post("/", zValidator("json", createDepartmentSchema), async (c) =>
  created(c, await md.createDepartment(c.var.db, c.req.valid("json"))),
);
departmentsRoute.patch("/:id", zValidator("json", updateDepartmentSchema), async (c) =>
  ok(
    c,
    await md.updateDepartment(
      c.var.db,
      idParam(c.req.param("id")),
      c.req.valid("json"),
    ),
  ),
);
departmentsRoute.delete("/:id", async (c) => {
  await md.deleteMaster(c.var.db, "department", idParam(c.req.param("id")), isForce(c));
  return ok(c, { deleted: true });
});

/* ------------------------------ People --------------------------- */
export const peopleRoute = new Hono<AppContext>();
peopleRoute.use("*", ownerWrites);
peopleRoute.get("/", async (c) => {
  const rows = await md.listPeople(c.var.db);
  return list(c, rows, rows.length, 500, 0);
});
peopleRoute.get("/:id", async (c) =>
  ok(c, await md.getPerson(c.var.db, idParam(c.req.param("id")))),
);
peopleRoute.post("/", zValidator("json", createPersonSchema), async (c) =>
  created(c, await md.createPerson(c.var.db, c.req.valid("json"))),
);
peopleRoute.patch("/:id", zValidator("json", updatePersonSchema), async (c) =>
  ok(
    c,
    await md.updatePerson(c.var.db, idParam(c.req.param("id")), c.req.valid("json")),
  ),
);
peopleRoute.delete("/:id", async (c) => {
  await md.deleteMaster(c.var.db, "person", idParam(c.req.param("id")), isForce(c));
  return ok(c, { deleted: true });
});

/* ----------------------------- Projects -------------------------- */
export const projectsRoute = new Hono<AppContext>();
projectsRoute.use("*", ownerWrites);
projectsRoute.get("/", async (c) => {
  const rows = await md.listProjects(c.var.db);
  return list(c, rows, rows.length, 500, 0);
});
projectsRoute.get("/:id", async (c) =>
  ok(c, await md.getProject(c.var.db, idParam(c.req.param("id")))),
);
projectsRoute.post("/", zValidator("json", createProjectSchema), async (c) =>
  created(c, await md.createProject(c.var.db, c.req.valid("json"))),
);
projectsRoute.patch("/:id", zValidator("json", updateProjectSchema), async (c) =>
  ok(
    c,
    await md.updateProject(c.var.db, idParam(c.req.param("id")), c.req.valid("json")),
  ),
);
projectsRoute.delete("/:id", async (c) => {
  await md.deleteMaster(c.var.db, "project", idParam(c.req.param("id")), isForce(c));
  return ok(c, { deleted: true });
});

/* ------------------------------ Labels --------------------------- */
export const labelsRoute = new Hono<AppContext>();
labelsRoute.use("*", ownerWrites);
labelsRoute.get("/", async (c) => {
  const rows = await md.listLabels(c.var.db);
  return list(c, rows, rows.length, 500, 0);
});
labelsRoute.get("/:id", async (c) =>
  ok(c, await md.getLabel(c.var.db, idParam(c.req.param("id")))),
);
labelsRoute.post("/", zValidator("json", createLabelSchema), async (c) =>
  created(c, await md.createLabel(c.var.db, c.req.valid("json"))),
);
labelsRoute.patch("/:id", zValidator("json", updateLabelSchema), async (c) =>
  ok(c, await md.updateLabel(c.var.db, idParam(c.req.param("id")), c.req.valid("json"))),
);
labelsRoute.delete("/:id", async (c) => {
  await md.deleteMaster(c.var.db, "label", idParam(c.req.param("id")), isForce(c));
  return ok(c, { deleted: true });
});
