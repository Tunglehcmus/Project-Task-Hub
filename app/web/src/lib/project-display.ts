import type { Project } from "@/types/task";

type ProjectNameParts = Pick<Project, "name" | "shortName" | "humanId">;

export const projectDisplayName = (project: ProjectNameParts | null | undefined) =>
  project?.shortName?.trim() || project?.name || "";

export const projectSearchKeywords = (project: ProjectNameParts) =>
  [project.name, project.shortName, project.humanId].filter(Boolean) as string[];
