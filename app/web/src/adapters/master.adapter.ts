import type {
  ApiPerson,
  Department,
  Label,
  Person,
  Project,
} from "@/types/task";

/**
 * Master-data adapters: normalise raw API rows into UI types.
 *
 * Only `Person.isActive` actually differs from the wire format (SQLite 0/1 →
 * boolean). Project/Department/Label already match the UI shape, so their
 * adapters are thin pass-throughs that keep the API↔UI boundary explicit and
 * give us one place to evolve if the contract ever drifts.
 */

export const toPerson = (raw: ApiPerson): Person => ({
  ...raw,
  isActive: raw.isActive !== 0,
});

export const toProject = (raw: Project): Project => raw;
export const toDepartment = (raw: Department): Department => raw;
export const toLabel = (raw: Label): Label => raw;
