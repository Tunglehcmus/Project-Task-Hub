import { describe, expect, it } from "vitest";
import { personComboboxOptions } from "@/lib/person-options";
import type { Department, Person, TaskView } from "@/types/task";

const people: Person[] = [
  { id: 1, name: "Brot", kind: "partner", departmentId: 1, telegramChatId: null, isActive: true },
  { id: 2, name: "Bằng", kind: "internal", departmentId: 2, telegramChatId: null, isActive: true },
  { id: 3, name: "Huyền", kind: "internal", departmentId: 3, telegramChatId: null, isActive: true },
];

const departments = new Map<number, Department>([
  [1, { id: 1, name: "Marketing", color: "purple" }],
  [2, { id: 2, name: "Tech", color: "yellow" }],
  [3, { id: 3, name: "Sales", color: "gray" }],
]);

const task = (id: number, assigneeId: number | null): TaskView =>
  ({
    id,
    assigneeId,
  }) as TaskView;

describe("personComboboxOptions", () => {
  it("sorts people by current task count descending, then by name", () => {
    const options = personComboboxOptions({
      people,
      departmentById: departments,
      tasks: [
        task(101, 2),
        task(102, 1),
        task(103, 2),
        task(104, 3),
        task(105, 2),
        task(106, 1),
      ],
    });

    expect(options.map((o) => o.label)).toEqual(["Bằng", "Brot", "Huyền"]);
    expect(options.map((o) => o.hint)).toEqual([undefined, undefined, undefined]);
    expect(options.map((o) => o.icon)).toEqual([undefined, undefined, undefined]);
    expect(options.map((o) => o.tag)).toEqual([undefined, undefined, undefined]);
    expect(options[0].keywords).toContain("3 task");
    expect(options[0].keywords).toContain("Tech");
  });
});
