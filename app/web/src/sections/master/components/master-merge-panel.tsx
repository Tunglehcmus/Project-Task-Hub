import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Merge,
  ScanSearch,
} from "lucide-react";
import { Button, Card, Combobox, type ComboboxOption } from "@/components/ui";
import {
  useMasterDuplicates,
  useMasterMerge,
  type MasterMergeEntity,
} from "@/hooks/queries/use-masters";
import type { DuplicateGroup, MergeResult } from "@/services/master.service";

const ENTITY_COPY: Record<MasterMergeEntity, { singular: string; source: string; target: string }> = {
  project: {
    singular: "dự án",
    source: "Dự án bị gộp",
    target: "Dự án giữ lại",
  },
  person: {
    singular: "người",
    source: "Người bị gộp",
    target: "Người giữ lại",
  },
  department: {
    singular: "bộ phận",
    source: "Bộ phận bị gộp",
    target: "Bộ phận giữ lại",
  },
  label: {
    singular: "nhãn",
    source: "Nhãn bị gộp",
    target: "Nhãn giữ lại",
  },
};

type MergeRow = { id: number; name: string; humanId?: string | null };

function optionLabel(row: MergeRow) {
  return row.humanId ? `${row.name} · ${row.humanId}` : row.name;
}

function resultLine(result: MergeResult) {
  const parts = [
    `${result.affectedTasks ?? result.reassignedTasks ?? 0} task`,
    result.affectedProjects || result.reassignedProjects
      ? `${result.affectedProjects ?? result.reassignedProjects} dự án liên quan`
      : null,
    result.affectedPeople || result.reassignedPeople
      ? `${result.affectedPeople ?? result.reassignedPeople} người liên quan`
      : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

/** One auto-detected duplicate group with a one-click "merge whole group" action. */
function DuplicateGroupCard({
  group,
  busy,
  onMerge,
}: {
  group: DuplicateGroup;
  busy: boolean;
  onMerge: (g: DuplicateGroup) => void;
}) {
  const keep = group.members.find((m) => m.id === group.canonicalId) ?? group.members[0];
  const drop = group.members.filter((m) => m.id !== group.canonicalId);
  const high = group.confidence === "high";
  return (
    <div className="rounded-md border border-border bg-card p-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              high ? "bg-success/15 text-success" : "bg-warning/15 text-warning"
            }`}
          >
            {high ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
            {high ? "Chắc chắn trùng" : "Cần xác nhận"}
          </span>
          <p className="text-xs text-muted-foreground">{group.reason}</p>
        </div>
        <Button type="button" size="sm" onClick={() => onMerge(group)} disabled={busy}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Merge size={14} />}
          Gộp nhóm
        </Button>
      </div>
      <div className="mt-2 space-y-0.5 text-sm">
        <div className="flex items-center gap-1.5">
          <CheckCircle2 size={14} className="shrink-0 text-success" />
          <span className="truncate">
            GIỮ <span className="font-medium">{keep.name}</span>
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">· {keep.usage} task</span>
        </div>
        {drop.map((m) => (
          <div key={m.id} className="flex items-center gap-1.5 pl-[3px] text-muted-foreground">
            <span className="w-3.5 shrink-0 text-center">↳</span>
            <span className="truncate line-through decoration-destructive/50">{m.name}</span>
            <span className="shrink-0 text-xs">· {m.usage} task → xóa</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MasterMergePanel<T extends MergeRow>({
  entity,
  rows,
}: {
  entity: MasterMergeEntity;
  rows: T[] | undefined;
}) {
  const copy = ENTITY_COPY[entity];
  const merge = useMasterMerge(entity);
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const [preview, setPreview] = useState<MergeResult | null>(null);

  // Auto-detect duplicates (deterministic scan in the Worker) — lazy behind the button.
  const [scanned, setScanned] = useState(false);
  const [busyGroup, setBusyGroup] = useState<number | null>(null);
  const dup = useMasterDuplicates(entity, scanned);
  const groups = dup.data?.groups ?? [];

  const options = useMemo<ComboboxOption[]>(
    () =>
      (rows ?? []).map((row) => ({
        value: row.id,
        label: optionLabel(row),
      })),
    [rows],
  );
  const fromName = rows?.find((r) => r.id === from)?.name ?? "";
  const toName = rows?.find((r) => r.id === to)?.name ?? "";
  const canPreview = from != null && to != null && from !== to;

  const runScan = () => {
    if (!scanned) setScanned(true);
    else dup.refetch();
  };

  const mergeGroup = async (g: DuplicateGroup) => {
    const keep = g.members.find((m) => m.id === g.canonicalId) ?? g.members[0];
    const drop = g.members.filter((m) => m.id !== g.canonicalId);
    if (
      !confirm(
        `Gộp ${drop.map((d) => `"${d.name}"`).join(", ")} vào "${keep.name}"?\n\n` +
          `${drop.length} bản ghi sẽ bị xóa, task được chuyển sang "${keep.name}".`,
      )
    )
      return;
    setBusyGroup(g.canonicalId);
    try {
      for (const d of drop) {
        await merge.mutateAsync({ from: d.id, to: g.canonicalId, dryRun: false });
      }
      await dup.refetch();
    } finally {
      setBusyGroup(null);
    }
  };

  const runPreview = async () => {
    if (!canPreview) return;
    const result = await merge.mutateAsync({ from: from!, to: to!, dryRun: true });
    setPreview(result);
  };
  const apply = async () => {
    if (!canPreview || !preview) return;
    if (!confirm(`Gộp "${fromName}" vào "${toName}"?\n\n"${fromName}" sẽ bị xóa.`)) return;
    await merge.mutateAsync({ from: from!, to: to!, dryRun: false });
    setFrom(null);
    setTo(null);
    setPreview(null);
    if (scanned) dup.refetch();
  };

  return (
    <Card className="border-warning/30 bg-warning/5 p-3">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-sm font-medium">
            <Merge size={15} className="text-warning" />
            Gộp {copy.singular} trùng
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Bấm <span className="font-medium">Quét trùng</span> để hệ thống tự tìm bản ghi trùng và
            đề xuất gộp, hoặc chọn thủ công bên dưới.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={runScan} disabled={dup.isFetching}>
          {dup.isFetching ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <ScanSearch size={15} />
          )}
          Quét trùng
        </Button>
      </div>

      {/* Auto-detected duplicate groups */}
      {scanned && (
        <div className="mb-3">
          {dup.isLoading ? (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 size={13} className="animate-spin" /> Đang quét…
            </p>
          ) : dup.isError ? (
            <p className="flex items-center gap-1.5 text-xs text-destructive">
              <AlertTriangle size={13} /> Không quét được: {(dup.error as Error)?.message}
            </p>
          ) : groups.length === 0 ? (
            <p className="flex items-center gap-1.5 text-xs text-success">
              <CheckCircle2 size={13} /> Không tìm thấy {copy.singular} trùng.
            </p>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                Tìm thấy <span className="font-medium text-foreground">{groups.length}</span> nhóm nghi trùng:
              </p>
              {groups.map((g) => (
                <DuplicateGroupCard
                  key={g.canonicalId}
                  group={g}
                  busy={busyGroup === g.canonicalId}
                  onMerge={mergeGroup}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Manual picker */}
      <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] md:items-center">
        <Combobox
          title={copy.source}
          value={from}
          options={options.filter((o) => o.value !== to)}
          onChange={(value) => {
            setFrom(value as number | null);
            setPreview(null);
          }}
          placeholder="Tìm bản ghi trùng…"
          allowClear
          clearLabel="— Chưa chọn —"
          triggerClassName="w-full"
        >
          <span className="flex min-h-10 w-full items-center rounded-md border border-border bg-card px-3 text-sm">
            <span className={fromName ? "truncate" : "text-muted-foreground"}>
              {fromName || copy.source}
            </span>
          </span>
        </Combobox>

        <ArrowRight className="hidden text-muted-foreground md:block" size={16} />

        <Combobox
          title={copy.target}
          value={to}
          options={options.filter((o) => o.value !== from)}
          onChange={(value) => {
            setTo(value as number | null);
            setPreview(null);
          }}
          placeholder="Tìm bản chuẩn…"
          allowClear
          clearLabel="— Chưa chọn —"
          triggerClassName="w-full"
        >
          <span className="flex min-h-10 w-full items-center rounded-md border border-border bg-card px-3 text-sm">
            <span className={toName ? "truncate" : "text-muted-foreground"}>
              {toName || copy.target}
            </span>
          </span>
        </Combobox>

        <Button
          type="button"
          variant="outline"
          onClick={runPreview}
          disabled={!canPreview || merge.isPending}
          className="md:justify-self-end"
        >
          {merge.isPending && !preview ? <Loader2 size={15} className="animate-spin" /> : null}
          Xem trước
        </Button>
      </div>

      {from != null && to != null && from === to && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-destructive">
          <AlertTriangle size={13} /> Không thể gộp một bản ghi vào chính nó.
        </p>
      )}

      {preview && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2">
          <p className="text-sm">
            <span className="font-medium">{fromName}</span>
            <span className="text-muted-foreground"> → </span>
            <span className="font-medium">{toName}</span>
            <span className="ml-2 text-xs text-muted-foreground">{resultLine(preview)}</span>
          </p>
          <Button
            type="button"
            onClick={apply}
            disabled={merge.isPending}
          >
            {merge.isPending ? <Loader2 size={15} className="animate-spin" /> : <Merge size={15} />}
            Gộp và xóa bản trùng
          </Button>
        </div>
      )}
    </Card>
  );
}
