import { describe, expect, it } from "vitest";
import { computeQuickCreateSuggest } from "@/lib/quick-create-suggest";
import type { Department, Label, Person, Project } from "@/types/task";

const project = (id: number, name: string, humanId?: string): Project =>
  ({ id, name, humanId }) as Project;
const person = (id: number, name: string, isActive = true): Person =>
  ({ id, name, isActive }) as Person;
const department = (id: number, name: string): Department =>
  ({ id, name }) as Department;
const label = (id: number, name: string): Label => ({ id, name }) as Label;

const DATA = {
  projects: [
    project(1, "Local AI & Data Pipeline", "PRJ-2026-002"),
    project(2, "Web-V2", "PRJ-2026-007"),
  ],
  people: [person(10, "Mai"), person(11, "Nam", false)],
  departments: [department(20, "Marketing")],
  labels: [label(30, "Revenue")],
};

describe("computeQuickCreateSuggest", () => {
  it("opens project suggestions after # and inserts bracket tokens", () => {
    const r = computeQuickCreateSuggest("Thêm task #", "Thêm task #".length, DATA)!;
    expect(r.kind).toBe("project");
    expect(r.items[0]).toMatchObject({
      name: "Local AI & Data Pipeline",
      token: "#[Local AI & Data Pipeline]",
      typeLabel: "Dự án",
    });
  });

  it("filters people and excludes inactive records", () => {
    const r = computeQuickCreateSuggest("Gọi +ma", "Gọi +ma".length, DATA)!;
    expect(r.items.map((i) => i.name)).toContain("Mai");
    expect(r.items.map((i) => i.name)).not.toContain("Nam");
  });

  it("offers create-new when the query has no exact match", () => {
    const r = computeQuickCreateSuggest("Task ^Ops", "Task ^Ops".length, DATA)!;
    expect(r.items.at(-1)).toMatchObject({
      action: "create",
      name: "Ops",
      token: "^[Ops]",
      typeLabel: "Tạo bộ phận",
    });
  });

  it("detects bracket tokens while typing", () => {
    const r = computeQuickCreateSuggest("Task #[web", "Task #[web".length, DATA)!;
    expect(r.symbol).toBe("#");
    expect(r.items[0].name).toBe("Web-V2");
  });
});
