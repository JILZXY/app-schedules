import { create } from "zustand";

export type NavSection =
  | "inicio"
  | "horarios"
  | "grupos"
  | "asignaturas"
  | "docentes"
  | "importar"
  | "generar"
  | "exportar";

interface AppState {
  activeView: NavSection;
  selectedVersionId: string | null;
  setActiveView: (view: NavSection) => void;
  setSelectedVersionId: (versionId: string | null) => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeView: "horarios",
  selectedVersionId: null,
  setActiveView: (view) => set({ activeView: view }),
  setSelectedVersionId: (versionId) => set({ selectedVersionId: versionId }),
}));
