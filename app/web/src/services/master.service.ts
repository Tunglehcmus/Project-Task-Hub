import { api } from "@/lib/api";
import type {
  ApiPerson,
  Department,
  Label,
  ListResult,
  Project,
} from "@/types/task";

type Entity = "projects" | "people" | "departments" | "labels";
export type MergeEntity = "project" | "person" | "department" | "label";
export type MergeResult = {
  entity: MergeEntity;
  fromId: number;
  toId: number;
  affectedTasks?: number;
  affectedProjects?: number;
  affectedPeople?: number;
  reassignedTasks?: number;
  reassignedProjects?: number;
  reassignedPeople?: number;
  wouldDelete?: boolean;
  dryRun?: boolean;
  merged?: boolean;
};

/** Returns raw API rows (e.g. ApiPerson with isActive:0|1); hooks adapt to UI types. */
function crud<T>(entity: Entity) {
  return {
    list: () => api.get<ListResult<T>>(`/api/${entity}`).then((r) => r.rows),
    create: (body: Record<string, unknown>) => api.post<T>(`/api/${entity}`, body),
    update: (id: number, body: Record<string, unknown>) =>
      api.patch<T>(`/api/${entity}/${id}`, body),
    remove: (id: number, force = false) =>
      api.del<{ deleted: boolean }>(`/api/${entity}/${id}${force ? "?force=true" : ""}`),
  };
}

export const projectService = crud<Project>("projects");
export const personService = crud<ApiPerson>("people");
export const departmentService = crud<Department>("departments");
export const labelService = crud<Label>("labels");

export type DuplicateMember = { id: number; name: string; humanId?: string | null; usage: number };
export type DuplicateGroup = {
  canonicalId: number;
  members: DuplicateMember[];
  confidence: "high" | "medium";
  reason: string;
};
export type DuplicatesResult = { entity: MergeEntity; groups: DuplicateGroup[] };

export const adminService = {
  merge: (body: {
    entity: MergeEntity;
    from: number | string;
    to: number | string;
    dryRun?: boolean;
  }) => api.post<MergeResult>("/api/admin/merge", body),
  duplicates: (entity: MergeEntity) =>
    api.get<DuplicatesResult>(`/api/admin/duplicates/${entity}`),
};
