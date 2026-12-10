import { describe, it, expect } from "vitest";
import { parseQuickAdd } from "@/lib/quick-add";

const REF = new Date("2026-06-13T03:00:00Z"); // fixed ref for deterministic dates

describe("parseQuickAdd", () => {
  it("extracts #project +person @label ^department pN + title", () => {
    const r = parseQuickAdd("Viết slide pitch #alpha +Việt @gấp ^Tech p1", REF);
    expect(r.title).toBe("Viết slide pitch");
    expect(r.project).toBe("alpha");
    expect(r.assignee).toBe("Việt");
    expect(r.labels).toEqual(["gấp"]);
    expect(r.department).toBe("Tech");
    expect(r.priority).toBe("urgent");
  });

  it("parses Vietnamese 'mai' → +1 day (UTC midnight) and strips it from title", () => {
    const r = parseQuickAdd("Gọi khách mai", REF);
    expect(r.dueAt).toBe("2026-06-14T00:00:00.000Z");
    expect(r.title).toBe("Gọi khách");
    expect(r.chips.some((c) => c.type === "due")).toBe(true);
  });

  it("normalizes hyphenated symbol values to spaces", () => {
    const r = parseQuickAdd("Task #du-an-moi", REF);
    expect(r.project).toBe("du an moi");
  });

  it("keeps exact bracket-token names for picked suggestions", () => {
    const r = parseQuickAdd(
      "Task #[Local AI & Data Pipeline] +[Nguyen Van A] ^[Marketing Ops] @[Revenue]",
      REF,
    );
    expect(r.title).toBe("Task");
    expect(r.project).toBe("Local AI & Data Pipeline");
    expect(r.assignee).toBe("Nguyen Van A");
    expect(r.department).toBe("Marketing Ops");
    expect(r.labels).toEqual(["Revenue"]);
  });

  it("collects multiple labels", () => {
    const r = parseQuickAdd("Fix bug @backend @urgent", REF);
    expect(r.labels).toEqual(["backend", "urgent"]);
    expect(r.title).toBe("Fix bug");
  });

  it("keeps unrecognized text fully in the title", () => {
    const r = parseQuickAdd("báo cáo hàng tháng", REF);
    expect(r.title).toBe("báo cáo hàng tháng");
    expect(r.chips.length).toBe(0);
    expect(r.dueAt).toBeUndefined();
  });
});
