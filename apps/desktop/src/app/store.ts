import { create } from "zustand";
import type { GenerarResult } from "../lib/types";

export interface GenerationRun {
  id: string;
  startedAt: number;
  estimatedTotalSeconds: number;
}

export type NavSection =
  | "inicio"
  | "horarios"
  | "datos"
  | "encuentros"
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
  lastDataView: NavSection;
  creationIntent: "grupos" | "asignaturas" | "docentes" | null;
  openCreate: (view: "grupos" | "asignaturas" | "docentes") => void;
  clearCreationIntent: () => void;
  selectedVersionId: string | null;
  motionPauses: string[];
  archiveNotice: string | null;
  activeGeneration: GenerationRun | null;
  lastGenerationResult: GenerarResult | null;
  lastGenerationError: string | null;
  setActiveView: (view: NavSection) => void;
  setSelectedVersionId: (versionId: string | null) => void;
  setMotionPause: (reason: string, paused: boolean) => void;
  setArchiveNotice: (message: string | null) => void;
  beginGeneration: (run: GenerationRun) => boolean;
  finishGeneration: (id: string, result: GenerarResult) => void;
  failGeneration: (id: string, error: string) => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeView: "horarios",
  lastDataView: "grupos",
  creationIntent: null,
  openCreate: (view) => set({ activeView: view, lastDataView: view, creationIntent: view }),
  clearCreationIntent: () => set({ creationIntent: null }),
  selectedVersionId: null,
  motionPauses: [],
  archiveNotice: null,
  activeGeneration: null,
  lastGenerationResult: null,
  lastGenerationError: null,
  setActiveView: (view) => set((state) => ({
    activeView: view === "datos" ? state.lastDataView : view,
    lastDataView: ["grupos", "asignaturas", "docentes", "encuentros"].includes(view) ? view : state.lastDataView,
    creationIntent: null,
  })),
  setSelectedVersionId: (versionId) => set({ selectedVersionId: versionId }),
  setArchiveNotice: (message) => set({ archiveNotice: message }),
  beginGeneration: (run) => {
    let accepted = false;
    set((state) => {
      if (state.activeGeneration) return state;
      accepted = true;
      return {
        activeGeneration: run,
        lastGenerationResult: null,
        lastGenerationError: null,
      };
    });
    return accepted;
  },
  finishGeneration: (id, result) => set((state) =>
    state.activeGeneration?.id === id
      ? { activeGeneration: null, lastGenerationResult: result, lastGenerationError: null }
      : state,
  ),
  failGeneration: (id, error) => set((state) =>
    state.activeGeneration?.id === id
      ? { activeGeneration: null, lastGenerationResult: null, lastGenerationError: error }
      : state,
  ),
  setMotionPause: (reason, paused) =>
    set((state) => ({
      motionPauses: paused
        ? state.motionPauses.includes(reason)
          ? state.motionPauses
          : [...state.motionPauses, reason]
        : state.motionPauses.filter((item) => item !== reason),
    })),
}));
