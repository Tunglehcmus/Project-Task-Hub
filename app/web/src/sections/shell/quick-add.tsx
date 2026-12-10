import { useMemo, useRef, useState } from "react";
import { Plus, X, Terminal, Search, Filter } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { Button, Input } from "@/components/ui";
import { ApiError } from "@/lib/api";
import {
  parseQuickAdd,
  quickAddToPayload,
  type ChipType,
} from "@/lib/quick-add";
import {
  parseQuickCommand,
  describeIntent,
  type ParsedQuickCommand,
} from "@/lib/quick-command";
import {
  computeQuickSuggest,
  STAGE_HINT,
  type Suggestion,
} from "@/lib/quick-suggest";
import {
  computeMasterFilter,
  FILTER_KIND_DOT,
  type FilterSuggestion,
} from "@/lib/quick-filter";
import {
  computeQuickCreateSuggest,
  type CreateTokenSuggestion,
} from "@/lib/quick-create-suggest";
import {
  computeInheritedFilters,
  type InheritKey,
} from "@/lib/quick-inherit";
import {
  useCreateTask,
  useSetStatus,
  usePatchTask,
  useAddSubtasks,
  useReparentTask,
  useCompleteTask,
  useCancelTask,
} from "@/hooks/queries/use-task-mutations";
import { useFilters } from "@/hooks/use-filters";
import type { CreateTaskInput } from "@/services/task.service";
import { useTasks } from "@/hooks/queries/use-tasks";
import {
  usePeople,
  useProjects,
  useDepartments,
  useLabels,
} from "@/hooks/queries/use-masters";
import { formatDue } from "@/lib/due";

// Entity accent chips. Text color is mode-aware via the --accent-*-text token
// (light = 600 shade, dark = 300 shade — see :root/.dark in index.css); the
// tint background stays mode-invariant, exactly as before.
const CHIP_STYLE: Record<ChipType, string> = {
  project: "bg-indigo-500/15 text-[var(--accent-project-text)]",
  label: "bg-purple-500/15 text-[var(--accent-label-text)]",
  assignee: "bg-blue-500/15 text-[var(--accent-assignee-text)]",
  department: "bg-emerald-500/15 text-[var(--accent-department-text)]",
  priority: "bg-orange-500/15 text-[var(--accent-priority-text)]",
  due: "bg-amber-500/15 text-[var(--accent-due-text)]",
};
const CHIP_PREFIX: Record<ChipType, string> = {
  project: "#",
  label: "@",
  assignee: "+",
  department: "^",
  priority: "",
  due: "🗓 ",
};

const CREATE_KIND_DOT: Record<CreateTokenSuggestion["kind"], string> = {
  project: "bg-indigo-500",
  assignee: "bg-blue-500",
  label: "bg-purple-500",
  department: "bg-emerald-500",
};

const QUICK_TOOLS = [
  { token: "#", label: "Dự án" },
  { token: "+", label: "PIC" },
  { token: "@", label: "Nhãn" },
  { token: "^", label: "Bộ phận" },
  { token: "p1", label: "Ưu tiên" },
  { token: "mai", label: "Hạn" },
  { token: ">", label: "Sửa" },
  { token: "/", label: "Lọc" },
] as const;

export function QuickAdd() {
  const [value, setValue] = useState("");
  const [forceTarget, setForceTarget] = useState<number | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [cursor, setCursor] = useState(0);
  // filter dimensions the user opted out of inheriting for this create (reset on clear)
  const [suppressed, setSuppressed] = useState<Set<InheritKey>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);

  const trimmed = value.trimStart();
  const isCommand = trimmed.startsWith(">");
  const isFilter = trimmed.startsWith("/");
  const isCreate = !isCommand && !isFilter;

  const parsed = useMemo(
    () => (isCreate ? parseQuickAdd(value) : null),
    [value, isCreate],
  );
  const command = useMemo<ParsedQuickCommand | null>(
    () => (isCommand ? parseQuickCommand(value) : null),
    [value, isCommand],
  );

  const create = useCreateTask();
  const setStatus = useSetStatus();
  const patch = usePatchTask();
  const addSubtasks = useAddSubtasks();
  const reparent = useReparentTask();
  const complete = useCompleteTask();
  const cancel = useCancelTask();

  // resolve refs/people against the loaded caches (deduped — same query keys)
  const { filters, setParam } = useFilters();
  const { data: tasks } = useTasks(filters);
  const { data: people } = usePeople();
  const { data: projects } = useProjects();
  const { data: departments } = useDepartments();
  const { data: labels } = useLabels();

  const suggest = useMemo(
    () => (isCommand ? computeQuickSuggest(value, tasks ?? [], people ?? []) : null),
    [isCommand, value, tasks, people],
  );
  const filter = useMemo(
    () =>
      isFilter
        ? computeMasterFilter(value, { projects, people, departments, labels })
        : null,
    [isFilter, value, projects, people, departments, labels],
  );
  const createToken = useMemo(
    () =>
      isCreate
        ? computeQuickCreateSuggest(value, cursor, {
            projects,
            people,
            departments,
            labels,
          })
        : null,
    [isCreate, value, cursor, projects, people, departments, labels],
  );

  // create-mode: dimensions inherited from the active board filter (so "filter
  // then quick-add" auto-tags the new task). An explicit #/+/^/@ token or a
  // per-dimension opt-out (suppressed) wins over the inherited filter.
  const inherited = useMemo(
    () =>
      isCreate
        ? computeInheritedFilters(parsed, filters, suppressed, {
            projects,
            people,
            departments,
          })
        : [],
    [isCreate, parsed, suppressed, filters, projects, people, departments],
  );

  // unified dropdown — task-command (>), master-filter (/), or create tokens (#/+/@/^)
  const cmdItems = suggest?.items ?? [];
  const filtItems = filter?.items ?? [];
  const createItems = createToken?.items ?? [];
  const count = isCommand
    ? cmdItems.length
    : isFilter
      ? filtItems.length
      : createItems.length;
  const showDropdown = count > 0 && !dismissed;
  const hi = Math.min(highlight, Math.max(count - 1, 0));

  const resolveTaskId = (ref: string): number | null => {
    if (/^\d+$/.test(ref)) return Number(ref);
    const r = ref.toLowerCase();
    return tasks?.find((t) => (t.humanId ?? "").toLowerCase() === r)?.id ?? null;
  };
  const resolvePersonId = (name: string): number | null => {
    const n = name.trim().toLowerCase();
    const exact = people?.find((p) => p.name.toLowerCase() === n);
    if (exact) return exact.id;
    const pref = (people ?? []).filter((p) =>
      p.name.toLowerCase().startsWith(n),
    );
    return pref.length === 1 ? pref[0].id : null;
  };

  const clear = () => {
    setValue("");
    setForceTarget(null);
    setDismissed(false);
    setHighlight(0);
    setCursor(0);
    setSuppressed(new Set());
  };

  const setInput = (next: string, nextCursor = next.length) => {
    setValue(next);
    setDismissed(false);
    setHighlight(0);
    setCursor(nextCursor);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const pick = (item: Suggestion) => {
    setInput(item.value);
  };

  const pickCreateToken = (item: CreateTokenSuggestion) => {
    if (!createToken) return;
    const [start, end] = createToken.range;
    const before = value.slice(0, start);
    const after = value.slice(end);
    const spacer = after && !/^\s/.test(after) ? " " : "";
    const insert = `${item.token} `;
    const next = before + insert + spacer + after;
    setInput(next, before.length + insert.length);
  };

  const insertQuickTool = (token: string) => {
    const input = inputRef.current;
    const start = input?.selectionStart ?? value.length;
    const end = input?.selectionEnd ?? start;
    const before = value.slice(0, start);
    const after = value.slice(end);
    const prefix = before && !/\s$/.test(before) ? " " : "";
    const suffix =
      token === ">" || token === "/"
        ? " "
        : after && !/^\s/.test(after)
          ? " "
          : "";
    const insert = `${prefix}${token}${suffix}`;
    setInput(before + insert + after, before.length + insert.length);
  };

  // `/` filter — apply the picked entity as a board filter and jump to it
  const applyFilter = (it: FilterSuggestion) => {
    if (it.kind === "project") setParam("project_id", it.id);
    else if (it.kind === "person") setParam("assignee_id", it.id);
    else if (it.kind === "department") setParam("department_id", it.id);
    else setParam("label", it.name);
    toast.success(`Lọc theo ${it.typeLabel.toLowerCase()}: ${it.name}`);
    clear();
  };

  const runCommand = () => {
    if (!command || command.error || !command.intent) return;
    const id = resolveTaskId(command.targetRef);
    if (id == null) {
      toast.error(`Không tìm thấy ${command.targetRef} trong danh sách hiện tại`);
      return;
    }
    const intent = command.intent;
    const done = { onSuccess: () => clear() } as const;

    switch (intent.type) {
      case "status":
        if (intent.status === "done") {
          if (forceTarget === id) {
            complete.mutate(
              { id, force: true },
              {
                onSuccess: () => {
                  toast.success("Đã hoàn tất (ép)");
                  clear();
                },
                onError: (e: Error) => {
                  setForceTarget(null);
                  toast.error(e.message);
                },
              },
            );
            return;
          }
          complete.mutate(
            { id },
            {
              onSuccess: () => {
                toast.success("Đã hoàn tất");
                clear();
              },
              onError: (e: Error) => {
                if (e instanceof ApiError && e.status === 409) {
                  setForceTarget(id);
                  toast.error("Còn việc con/checklist mở — Enter lần nữa để ép");
                } else toast.error(e.message);
              },
            },
          );
        } else {
          setStatus.mutate({ id, status: intent.status }, done);
        }
        break;
      case "cancel":
        cancel.mutate({ id, reason: intent.reason }, done);
        break;
      case "assignee": {
        const pid = resolvePersonId(intent.name);
        if (pid == null) {
          toast.error(`Không tìm thấy người: ${intent.name}`);
          return;
        }
        patch.mutate({ id, patch: { assignee: pid } }, done);
        break;
      }
      case "subtasks":
        addSubtasks.mutate({ id, subjects: intent.subjects }, done);
        break;
      case "title":
        patch.mutate({ id, patch: { title: intent.title } }, done);
        break;
      case "reparent": {
        const pid = resolveTaskId(intent.parentRef);
        if (pid == null) {
          toast.error(`Không tìm thấy task cha ${intent.parentRef}`);
          return;
        }
        reparent.mutate({ id, parentTaskId: pid }, done);
        break;
      }
      case "promote":
        reparent.mutate({ id, parentTaskId: null }, done);
        break;
    }
  };

  const submitCreate = () => {
    if (!parsed?.title.trim() || create.isPending) return;
    // start from typed tokens, then fill empty dimensions from the active filter
    const payload: CreateTaskInput = { ...quickAddToPayload(parsed) };
    for (const it of inherited) {
      if (it.key === "project") payload.project = it.value;
      else if (it.key === "assignee") payload.assignee = it.value;
      else if (it.key === "department") payload.department = it.value;
      else if (it.key === "label")
        payload.labels = [...(payload.labels ?? []), it.value];
    }
    create.mutate(payload, { onSuccess: () => clear() });
  };

  const submit = () => {
    if (isCommand) runCommand();
    else if (isFilter) {
      const it = filtItems[hi];
      if (it) applyFilter(it);
    } else submitCreate();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (showDropdown) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlight((h) => Math.min(h + 1, count - 1));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlight((h) => Math.max(h - 1, 0));
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setDismissed(true);
        return;
      }
      if (isFilter && (e.key === "Enter" || e.key === "Tab")) {
        // filter: Enter/Tab applies the highlighted entity immediately
        const it = filtItems[hi];
        if (it) {
          e.preventDefault();
          applyFilter(it);
          return;
        }
      }
      if (isCommand && (e.key === "Enter" || e.key === "Tab")) {
        const item = cmdItems[hi];
        // pick the highlighted suggestion if it changes the bar; else run it
        if (item && item.value !== value) {
          e.preventDefault();
          pick(item);
          return;
        }
        if (e.key === "Tab") return;
      }
      if (isCreate && createToken && (e.key === "Enter" || e.key === "Tab")) {
        const item = createItems[hi];
        if (item) {
          e.preventDefault();
          pickCreateToken(item);
          return;
        }
      }
    }
    if (e.key === "Enter") submit();
  };

  // remove a single create-token by its exact source range
  const unparse = (i: number) => {
    const c = parsed?.chips[i];
    if (!c) return;
    const [s, e] = c.range;
    setValue((v) => (v.slice(0, s) + v.slice(e)).replace(/\s{2,}/g, " ").trim());
  };

  return (
    <div className="relative rounded-lg border border-border bg-card p-2">
      <div className="flex items-center gap-2">
        {isCommand ? (
          <Terminal size={16} className="ml-1 text-primary" />
        ) : isFilter ? (
          <Search size={16} className="ml-1 text-primary" />
        ) : (
          <Plus size={16} className="ml-1 text-muted-foreground" />
        )}
        <Input
          ref={inputRef}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setCursor(e.target.selectionStart ?? e.target.value.length);
            setForceTarget(null);
            setDismissed(false);
            setHighlight(0);
          }}
          onClick={(e) => setCursor(e.currentTarget.selectionStart ?? value.length)}
          onKeyDown={onKeyDown}
          onKeyUp={(e) => setCursor(e.currentTarget.selectionStart ?? value.length)}
          onSelect={(e) => setCursor(e.currentTarget.selectionStart ?? value.length)}
          placeholder="Thêm task nhanh…  #dự-án +người @nhãn ^bộ-phận p1 (mai)   ·   > sửa nhanh   ·   / lọc dự-án·người·bộ-phận"
          className="border-0 focus:ring-0"
          autoFocus
        />
        <Button
          onClick={submit}
          disabled={
            isCommand
              ? !command || !!command.error || !command.intent
              : isFilter
                ? filtItems.length === 0
                : !parsed?.title.trim() || create.isPending
          }
        >
          {isCommand ? "Chạy" : isFilter ? "Lọc" : "Thêm"}
        </Button>
      </div>

      {/* stepwise suggestion dropdown — task command (>), filter (/), or create tokens */}
      {showDropdown ? (
        <div className="absolute left-2 right-2 top-full z-40 mt-1 overflow-hidden rounded-md border border-border bg-card shadow-lg">
          {isCommand && suggest && STAGE_HINT[suggest.stage] && (
            <div className="border-b border-border bg-muted/40 px-3 py-1 text-[11px] text-muted-foreground">
              {STAGE_HINT[suggest.stage]}
            </div>
          )}
          {isFilter && (
            <div className="border-b border-border bg-muted/40 px-3 py-1 text-[11px] text-muted-foreground">
              Tìm dự án · người · bộ phận · nhãn để lọc bảng
            </div>
          )}
          {isCreate && createToken && (
            <div className="border-b border-border bg-muted/40 px-3 py-1 text-[11px] text-muted-foreground">
              Chọn {createToken.symbol} để gắn nhanh; mục mới sẽ được tạo khi lưu task
            </div>
          )}
          <ul className="max-h-64 overflow-y-auto py-1">
            {isCommand &&
              cmdItems.map((it, i) => (
                <li key={it.key}>
                  <button
                    type="button"
                    onMouseEnter={() => setHighlight(i)}
                    onMouseDown={(e) => {
                      e.preventDefault(); // keep focus in the input
                      pick(it);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm",
                      i === hi ? "bg-primary/10" : "hover:bg-muted",
                    )}
                  >
                    <span className="truncate font-medium">{it.primary}</span>
                    {it.secondary && (
                      <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
                        {it.secondary}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            {isFilter &&
              filtItems.map((it, i) => (
                <li key={it.key}>
                  <button
                    type="button"
                    onMouseEnter={() => setHighlight(i)}
                    onMouseDown={(e) => {
                      e.preventDefault(); // keep focus in the input
                      applyFilter(it);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm",
                      i === hi ? "bg-primary/10" : "hover:bg-muted",
                    )}
                  >
                    <span
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        FILTER_KIND_DOT[it.kind],
                      )}
                    />
                    <span className="truncate font-medium">{it.name}</span>
                    <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
                      {it.typeLabel}
                    </span>
                  </button>
                </li>
              ))}
            {isCreate &&
              createItems.map((it, i) => (
                <li key={it.key}>
                  <button
                    type="button"
                    onMouseEnter={() => setHighlight(i)}
                    onMouseDown={(e) => {
                      e.preventDefault(); // keep focus in the input
                      pickCreateToken(it);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm",
                      i === hi ? "bg-primary/10" : "hover:bg-muted",
                    )}
                  >
                    <span
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        CREATE_KIND_DOT[it.kind],
                      )}
                    />
                    <span className="truncate font-medium">{it.name}</span>
                    {it.secondary && (
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {it.secondary}
                      </span>
                    )}
                    <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
                      {it.typeLabel}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
          <div className="border-t border-border px-3 py-1 text-[10px] text-muted-foreground">
            {isFilter
              ? "↑↓ chọn · Enter/Tab để lọc · Esc đóng"
              : isCreate
                ? "↑↓ chọn · Enter/Tab điền token · Esc đóng"
                : "↑↓ chọn · Enter/Tab điền · Enter lần nữa để chạy · Esc đóng"}
          </div>
        </div>
      ) : (
        isCommand &&
        command && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 px-7 text-xs">
            {command.error ? (
              <span className="text-destructive">⚠ {command.error}</span>
            ) : (
              <>
                <span className="inline-flex items-center rounded-full bg-primary/15 px-2 py-0.5 font-medium text-primary">
                  {command.targetRef}
                </span>
                {command.intent && (
                  <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 font-medium text-foreground">
                    {describeIntent(command.intent)}
                  </span>
                )}
                {forceTarget != null && (
                  <span className="text-warning">
                    · Enter lần nữa để ép hoàn tất
                  </span>
                )}
              </>
            )}
          </div>
        )
      )}

      {isCreate && !showDropdown && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 px-7 text-xs">
          {QUICK_TOOLS.map((tool) => (
            <button
              key={tool.token}
              type="button"
              onClick={() => insertQuickTool(tool.token)}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
            >
              <span className="font-semibold text-foreground">{tool.token}</span>
              {tool.label}
            </button>
          ))}
        </div>
      )}

      {/* inherited from the active board filter — applied to the new task; click to drop */}
      {isCreate && inherited.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 px-7 text-xs">
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <Filter size={12} /> Theo bộ lọc:
          </span>
          {inherited.map((it) => (
            <button
              key={it.key}
              type="button"
              onClick={() => setSuppressed((s) => new Set(s).add(it.key))}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2 py-0.5 font-medium",
                CHIP_STYLE[it.key],
              )}
              title="Bỏ áp dụng bộ lọc này cho task mới"
              aria-label={`Bỏ áp dụng ${it.label}`}
            >
              {CHIP_PREFIX[it.key]}
              {it.label}
              <X size={11} className="opacity-60" />
            </button>
          ))}
        </div>
      )}

      {/* create-mode chips */}
      {isCreate && parsed && parsed.chips.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 px-7 text-xs">
          {parsed.title && (
            <span className="text-muted-foreground">“{parsed.title}”</span>
          )}
          {parsed.chips.map((c, i) => (
            <button
              key={`${c.type}-${i}`}
              onClick={() => unparse(i)}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${CHIP_STYLE[c.type]}`}
              title="Bỏ nhận diện"
              aria-label={`Bỏ nhận diện ${c.value}`}
            >
              {CHIP_PREFIX[c.type]}
              {c.type === "due" ? formatDue(parsed.dueAt ?? null, c.value) : c.value}
              <X size={11} className="opacity-60" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
