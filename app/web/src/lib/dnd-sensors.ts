import {
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type SensorDescriptor,
  type SensorOptions,
} from "@dnd-kit/core";
import type { KeyboardCoordinateGetter } from "@dnd-kit/core";

/**
 * Shared DnD sensors for all board views (List/Kanban/Calendar).
 *
 * Split by input type instead of one PointerSensor so touch scrolling works:
 * - Mouse: drag starts after 5px, same feel as before.
 * - Touch: drag starts only after a 250ms LONG-PRESS (moving >8px within the
 *   delay cancels into a normal scroll). Draggables must NOT use
 *   `touch-action: none`, otherwise the browser can never pan — use
 *   `touch-manipulation` (or `touch-none` only on tiny dedicated handles).
 * - Keyboard: pass `coordinateGetter` (e.g. sortableKeyboardCoordinates) where
 *   the view is a SortableContext.
 */
export function useBoardSensors(
  coordinateGetter?: KeyboardCoordinateGetter,
): SensorDescriptor<SensorOptions>[] {
  return useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, coordinateGetter ? { coordinateGetter } : {}),
  );
}
