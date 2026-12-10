import { taskEvents } from "../db/schema";
import type { DB, Actor } from "./types";

export type EventInput = {
  taskId?: number | null;
  eventType: string; // created | status_changed | updated | cancelled | ...
  actor: Actor;
  oldStatus?: string | null;
  newStatus?: string | null;
  payload?: unknown;
};

/** Row values for a task_events insert — usable standalone or inside db.batch(). */
export function eventValues(e: EventInput) {
  return {
    taskId: e.taskId ?? null,
    eventType: e.eventType,
    actorType: e.actor.type,
    actorId: e.actor.id ?? null,
    oldStatus: e.oldStatus ?? null,
    newStatus: e.newStatus ?? null,
    payload: e.payload === undefined ? null : JSON.stringify(e.payload),
  };
}

/** Append one audit event (PRD §5.2 — every status change writes one). */
export async function logEvent(db: DB, e: EventInput): Promise<void> {
  await db.insert(taskEvents).values(eventValues(e));
}
