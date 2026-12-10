import { describe, it, expect } from "vitest";
import { parseQuickCommand, isTaskRef } from "@/lib/quick-command";

describe("isTaskRef", () => {
  it("accepts a human-id or a numeric id, rejects junk", () => {
    expect(isTaskRef("TASK-2026-0042")).toBe(true);
    expect(isTaskRef("42")).toBe(true);
    expect(isTaskRef("nope")).toBe(false);
    expect(isTaskRef("TASK-26-42")).toBe(false);
  });
});

describe("parseQuickCommand", () => {
  it("returns null for a non-command (create path)", () => {
    expect(parseQuickCommand("Viết báo cáo #Q3")).toBeNull();
  });

  it("parses status words", () => {
    expect(parseQuickCommand(">TASK-2026-0042 done")).toMatchObject({
      targetRef: "TASK-2026-0042",
      intent: { type: "status", status: "done" },
    });
    expect(parseQuickCommand(">42 todo")?.intent).toEqual({
      type: "status",
      status: "not_started",
    });
    expect(parseQuickCommand(">TASK-2026-0042 doing")?.error).toMatch(
      /Không hiểu/i,
    );
  });

  it("parses cancel with and without a reason", () => {
    expect(parseQuickCommand(">42 cancel")?.intent).toEqual({ type: "cancel" });
    expect(parseQuickCommand(">42 cancel: trùng kế hoạch")?.intent).toEqual({
      type: "cancel",
      reason: "trùng kế hoạch",
    });
  });

  it("parses a PIC change (name may contain spaces)", () => {
    expect(parseQuickCommand(">42 +Nguyen Van A")?.intent).toEqual({
      type: "assignee",
      name: "Nguyen Van A",
    });
  });

  it("parses subtasks split on ';'", () => {
    expect(parseQuickCommand(">42 sub: a; b ; c")?.intent).toEqual({
      type: "subtasks",
      subjects: ["a", "b", "c"],
    });
  });

  it("parses reparent + promote + rename", () => {
    expect(parseQuickCommand(">42 under TASK-2026-0001")?.intent).toEqual({
      type: "reparent",
      parentRef: "TASK-2026-0001",
    });
    expect(parseQuickCommand(">42 unparent")?.intent).toEqual({
      type: "promote",
    });
    expect(parseQuickCommand(">42 title: Tên mới")?.intent).toEqual({
      type: "title",
      title: "Tên mới",
    });
  });

  it("errors on an invalid target — never falls through to create", () => {
    const r = parseQuickCommand(">notatask done");
    expect(r?.intent).toBeUndefined();
    expect(r?.error).toMatch(/không hợp lệ/i);
  });

  it("errors on an unknown verb", () => {
    expect(parseQuickCommand(">42 frobnicate")?.error).toMatch(/Không hiểu/i);
  });
});
