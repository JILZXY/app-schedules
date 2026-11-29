import { create } from "zustand";

export type NavSection =
  | "inicio"
  | "horarios"
  | "grupos"
  | "asignaturas"
  | "docentes"
  | "importar"
  | "generar";

interface AppState {
  activeView: NavSection;
  setActiveView: (view: NavSection) => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeView: "horarios",
  setActiveView: (view) => set({ activeView: view }),
}));
