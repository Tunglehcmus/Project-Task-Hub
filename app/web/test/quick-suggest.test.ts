import { describe, it, expect } from "vitest";
import { computeQuickSuggest } from "@/lib/quick-suggest";
import type { Person, TaskView } from "@/types/task";

const task = (
  id: number,
  humanId: string,
  title: string,
  statusCategory: TaskView["statusCategory"] = "not_started",
  parentTaskId: number | null = null,
): TaskView =>
  ({
    id,
    humanId,
    title,
    statusCategory,
    parentTaskId,
    subtasks: { total: 0, done: 0 },
  }) as unknown as TaskView;

const person = (id: number, name: string, isActive = true): Person =>
  ({
    id,
    name,
    departmentId: null,
    telegramChatId: null,
    isActive: !!isActive,
  }) as Person;

const TASKS = [
  task(1, "TASK-2026-0001", "Viết báo cáo Q3"),
  task(2, "TASK-2026-0002", "Làm slide pitch"),
];
const PEOPLE = [person(10, "Mai"), person(11, "Minh"), person(12, "Nam", false)];

describe("computeQuickSuggest", () => {
  it("returns null when not a command", () => {
    expect(computeQuickSuggest("viết gì đó", TASKS, PEOPLE)).toBeNull();
  });

  it("TARGET stage: searches tasks by title fragment", () => {
    const s = computeQuickSuggest(">báo cáo", TASKS, PEOPLE)!;
    expect(s.stage).toBe("target");
    expect(s.items[0].primary).toBe("Viết báo cáo Q3");
    expect(s.items[0].value).toBe(">TASK-2026-0001 ");
  });

  it("TARGET stage: searches by id fragment too", () => {
    const s = computeQuickSuggest(">0002", TASKS, PEOPLE)!;
    expect(s.items[0].primary).toBe("Làm slide pitch");
  });

  it("VERB stage after a locked target, filterable", () => {
    const s = computeQuickSuggest(">TASK-2026-0001 ", TASKS, PEOPLE)!;
    expect(s.stage).toBe("verb");
    expect(s.items.some((i) => i.primary === "done")).toBe(true);
    const s2 = computeQuickSuggest(">TASK-2026-0001 do", TASKS, PEOPLE)!;
    expect(s2.items.every((i) => i.primary.startsWith("do"))).toBe(true);
  });

  it("PIC stage suggests ACTIVE people only", () => {
    const s = computeQuickSuggest(">TASK-2026-0001 +", TASKS, PEOPLE)!;
    expect(s.stage).toBe("pic");
    const names = s.items.map((i) => i.primary);
    expect(names).toContain("Mai");
    expect(names).not.toContain("Nam"); // inactive
    expect(s.items.find((i) => i.primary === "Mai")!.value).toBe(
      ">TASK-2026-0001 +Mai",
    );
  });

  it("PARENT stage excludes self + non-root tasks", () => {
    const tasks = [...TASKS, task(3, "TASK-2026-0003", "con", "not_started", 1)];
    const s = computeQuickSuggest(">TASK-2026-0002 under ", tasks, PEOPLE)!;
    expect(s.stage).toBe("parent");
    // the offered PARENT ref is the token after "under "
    const parents = s.items.map((i) => i.value.split(" under ")[1]);
    expect(parents).toContain("TASK-2026-0001"); // root → ok
    expect(parents).not.toContain("TASK-2026-0002"); // self → excluded
    expect(parents).not.toContain("TASK-2026-0003"); // a subtask → excluded
  });

  it("free-text verbs (sub:/title:/cancel:) yield no dropdown", () => {
    const s = computeQuickSuggest(">TASK-2026-0001 sub: a; b", TASKS, PEOPLE)!;
    expect(s.stage).toBe("none");
    expect(s.items).toHaveLength(0);
  });
});
