import { create } from "zustand";

/** Which task's detail drawer is open (right slide-over). Null = closed. */
interface TaskDrawerState {
  openId: number | null;
  open: (id: number) => void;
  close: () => void;
}

export const useTaskDrawer = create<TaskDrawerState>((set) => ({
  openId: null,
  open: (id) => set({ openId: id }),
  close: () => set({ openId: null }),
}));
