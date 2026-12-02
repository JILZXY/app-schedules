import { create } from "zustand";

export type NavSection =
  | "inicio"
  | "horarios"
  | "grupos"
  | "asignaturas"
  | "docentes"
  | "importar"
  | "generar"
  | "exportar"
  | "manual"
  | "archivos";

interface AppState {
  activeView: NavSection;
  selectedVersionId: string | null;
  motionPauses: string[];
  archiveNotice: string | null;
  setActiveView: (view: NavSection) => void;
  setSelectedVersionId: (versionId: string | null) => void;
  setMotionPause: (reason: string, paused: boolean) => void;
  setArchiveNotice: (message: string | null) => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeView: "horarios",
  selectedVersionId: null,
  motionPauses: [],
  archiveNotice: null,
  setActiveView: (view) => set({ activeView: view }),
  setSelectedVersionId: (versionId) => set({ selectedVersionId: versionId }),
  setArchiveNotice: (message) => set({ archiveNotice: message }),
  setMotionPause: (reason, paused) =>
    set((state) => ({
      motionPauses: paused
        ? state.motionPauses.includes(reason)
          ? state.motionPauses
          : [...state.motionPauses, reason]
        : state.motionPauses.filter((item) => item !== reason),
    })),
}));
