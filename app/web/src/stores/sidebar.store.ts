import { create } from "zustand";

/** Mobile off-canvas sidebar open state (static/in-flow on lg+). */
interface SidebarState {
  open: boolean;
  toggle: () => void;
  close: () => void;
}

export const useSidebar = create<SidebarState>((set) => ({
  open: false,
  toggle: () => set((s) => ({ open: !s.open })),
  close: () => set({ open: false }),
}));
