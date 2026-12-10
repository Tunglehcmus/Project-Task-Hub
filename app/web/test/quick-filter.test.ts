import { describe, it, expect } from "vitest";
import { computeMasterFilter } from "@/lib/quick-filter";
import type { Department, Label, Person, Project } from "@/types/task";

const project = (id: number, name: string): Project =>
  ({ id, name }) as Project;
const person = (id: number, name: string): Person => ({ id, name }) as Person;
const department = (id: number, name: string): Department =>
  ({ id, name }) as Department;
const label = (id: number, name: string): Label => ({ id, name }) as Label;

const DATA = {
  projects: [project(1, "Báo cáo Q3"), project(2, "Website mới")],
  people: [person(10, "Mai"), person(11, "Minh"), person(12, "Nam")],
  departments: [department(20, "Marketing"), department(21, "Kỹ thuật")],
  labels: [label(30, "gấp"), label(31, "khách-hàng")],
};

describe("computeMasterFilter", () => {
  it("returns null when not a / filter", () => {
    expect(computeMasterFilter("viết gì đó", DATA)).toBeNull();
    expect(computeMasterFilter("> done", DATA)).toBeNull();
  });

  it("lists across all kinds for a bare /", () => {
    const r = computeMasterFilter("/", DATA)!;
    expect(r.query).toBe("");
    const kinds = new Set(r.items.map((i) => i.kind));
    expect(kinds).toEqual(new Set(["project", "department", "label", "person"]));
  });

  it("matches by case-insensitive substring across kinds", () => {
    const r = computeMasterFilter("/ma", DATA)!;
    expect(r.query).toBe("ma");
    const names = r.items.map((i) => i.name);
    expect(names).toContain("Marketing"); // department
    expect(names).toContain("Mai"); // person
    expect(names).not.toContain("Minh");
  });

  it("tags each item with kind + Vietnamese type label + id", () => {
    const r = computeMasterFilter("/báo", DATA)!;
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({
      kind: "project",
      id: 1,
      name: "Báo cáo Q3",
      typeLabel: "Dự án",
    });
  });

  it("orders small sets before the long people list", () => {
    // 'n' matches a department (none), label (none), and a person (Nam) +
    // 'Website mới'? no. Use a query hitting a project and a person.
    const r = computeMasterFilter("/m", DATA)!;
    const firstPerson = r.items.findIndex((i) => i.kind === "person");
    const firstProject = r.items.findIndex((i) => i.kind === "project");
    expect(firstProject).toBeGreaterThanOrEqual(0);
    expect(firstProject).toBeLessThan(firstPerson);
  });

  it("caps results at 8", () => {
    const many = {
      people: Array.from({ length: 20 }, (_, i) => person(100 + i, `Người ${i}`)),
    };
    const r = computeMasterFilter("/người", many)!;
    expect(r.items.length).toBeLessThanOrEqual(8);
  });

  it("tolerates missing caches", () => {
    expect(computeMasterFilter("/abc", {})!.items).toEqual([]);
  });
});
