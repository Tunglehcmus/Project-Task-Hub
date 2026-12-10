import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { queryKeys } from "@/config/query-keys";
import {
  departmentService,
  labelService,
  personService,
  projectService,
  adminService,
  type MergeEntity,
  type MergeResult,
  type DuplicatesResult,
} from "@/services/master.service";
import {
  toDepartment,
  toLabel,
  toPerson,
  toProject,
} from "@/adapters/master.adapter";
import type { Department, Label, Person, Project } from "@/types/task";

export const useProjects = () =>
  useQuery({
    queryKey: queryKeys.projects,
    queryFn: projectService.list,
    select: (rows) => rows.map(toProject),
  });
export const usePeople = () =>
  useQuery({
    queryKey: queryKeys.people,
    queryFn: personService.list,
    select: (rows) => rows.map(toPerson),
  });
export const useDepartments = () =>
  useQuery({
    queryKey: queryKeys.departments,
    queryFn: departmentService.list,
    select: (rows) => rows.map(toDepartment),
  });
export const useLabels = () =>
  useQuery({
    queryKey: queryKeys.labels,
    queryFn: labelService.list,
    select: (rows) => rows.map(toLabel),
  });

const SERVICES = {
  projects: projectService,
  people: personService,
  departments: departmentService,
  labels: labelService,
} as const;
const KEYS = {
  projects: queryKeys.projects,
  people: queryKeys.people,
  departments: queryKeys.departments,
  labels: queryKeys.labels,
} as const;

export type MasterEntity = keyof typeof SERVICES;
export type MasterMergeEntity = MergeEntity;

interface CrudOps {
  create: (b: Record<string, unknown>) => Promise<unknown>;
  update: (id: number, b: Record<string, unknown>) => Promise<unknown>;
  remove: (id: number, force?: boolean) => Promise<unknown>;
}

/** Generic create/update/delete for any master entity, with toast + invalidation. */
export function useMasterMutations(entity: MasterEntity) {
  const qc = useQueryClient();
  const svc = SERVICES[entity] as unknown as CrudOps;
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: KEYS[entity] });
    qc.invalidateQueries({ queryKey: queryKeys.tasks.all });
  };
  return {
    create: useMutation({
      mutationFn: (b: Record<string, unknown>) => svc.create(b),
      onSuccess: () => {
        toast.success("Đã tạo");
        invalidate();
      },
      onError: (e: Error) => toast.error(e.message),
    }),
    update: useMutation({
      mutationFn: ({ id, body }: { id: number; body: Record<string, unknown> }) =>
        svc.update(id, body),
      onSuccess: () => {
        toast.success("Đã lưu");
        invalidate();
      },
      onError: (e: Error) => toast.error(e.message),
    }),
    remove: useMutation({
      mutationFn: ({ id, force }: { id: number; force?: boolean }) =>
        svc.remove(id, force),
      onSuccess: () => {
        toast.success("Đã xóa");
        invalidate();
      },
      // 409 (still referenced) is handled by the component's confirm→force flow;
      // don't also pop a generic error toast for it.
      onError: (e: Error) => {
        if (!(e instanceof ApiError && e.status === 409)) toast.error(e.message);
      },
    }),
  };
}

/** Lazy duplicate scan — only runs after `enabled` (a scan button) flips true. */
export function useMasterDuplicates(entity: MasterMergeEntity, enabled: boolean) {
  return useQuery<DuplicatesResult>({
    queryKey: ["admin", "duplicates", entity],
    queryFn: () => adminService.duplicates(entity),
    enabled,
    staleTime: 0,
    gcTime: 0,
  });
}

export function useMasterMerge(entity: MasterMergeEntity) {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: queryKeys.projects });
    qc.invalidateQueries({ queryKey: queryKeys.people });
    qc.invalidateQueries({ queryKey: queryKeys.departments });
    qc.invalidateQueries({ queryKey: queryKeys.labels });
    qc.invalidateQueries({ queryKey: queryKeys.tasks.all });
    qc.invalidateQueries({ queryKey: queryKeys.summary });
  };
  return useMutation({
    mutationFn: (body: { from: number; to: number; dryRun?: boolean }) =>
      adminService.merge({ entity, ...body }),
    onSuccess: (result: MergeResult) => {
      if (result.merged) {
        toast.success("Đã gộp");
        invalidate();
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export type { Department, Label, Person, Project };
