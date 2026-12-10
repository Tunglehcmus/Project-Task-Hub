import { describe, it, expect } from "vitest";
import { parseIntakeLines, previewToItem } from "@/lib/workflow-intake";

// local-noon ref date keeps weekday/relative parsing stable across timezones
const REF = new Date(2026, 5, 22, 12);

describe("parseIntakeLines", () => {
  it("drops blank lines and parses one row per non-empty line", () => {
    const rows = parseIntakeLines("Làm slide\n\n   \nGọi khách", REF);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.title)).toEqual(["Làm slide", "Gọi khách"]);
    expect(rows.every((r) => r.hasTitle)).toBe(true);
  });

  it("extracts quick-add tokens (project / assignee / priority)", () => {
    const [row] = parseIntakeLines("Làm slide demo #Alpha +Việt p1", REF);
    expect(row.title).toBe("Làm slide demo");
    expect(row.project).toBe("Alpha");
    expect(row.assignee).toBe("Việt");
    expect(row.priority).toBe("urgent");
  });

  it("flags a token-only line as having no title (→ needs_review)", () => {
    const [row] = parseIntakeLines("#OnlyProject", REF);
    expect(row.title).toBe("");
    expect(row.hasTitle).toBe(false);
    expect(row.project).toBe("OnlyProject");
  });

  it("previewToItem normalises optional fields to null/array", () => {
    const [row] = parseIntakeLines("Viết báo cáo #Beta", REF);
    const item = previewToItem(row);
    expect(item.title).toBe("Viết báo cáo");
    expect(item.project).toBe("Beta");
    expect(item.assignee).toBeNull();
    expect(item.labels).toEqual([]);
    expect(item.rawText).toBe("Viết báo cáo #Beta");
  });
});
