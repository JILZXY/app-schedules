import { create } from "zustand";
import { useAppStore } from "../../app/store";
import { GUIDE_STEPS } from "./roadmap";

interface GuideState {
  activeIndex: number | null;
  manualSection: string | null;
  start: (index: number) => void;
  next: () => void;
  previous: () => void;
  close: (returnToManual?: boolean) => void;
}

export const useGuideStore = create<GuideState>((set, get) => ({
  activeIndex: null,
  manualSection: null,
  start: (index) => {
    const safe = Math.max(0, Math.min(GUIDE_STEPS.length - 1, index));
    useAppStore.getState().setActiveView(GUIDE_STEPS[safe].view ?? GUIDE_STEPS[safe].stage.view);
    set({ activeIndex: safe, manualSection: GUIDE_STEPS[safe].stage.id });
  },
  next: () => {
    const index = get().activeIndex;
    if (index === null) return;
    if (GUIDE_STEPS[index + 1]?.stage.id !== GUIDE_STEPS[index].stage.id) get().close(true);
    else get().start(index + 1);
  },
  previous: () => {
    const index = get().activeIndex;
    if (index !== null && GUIDE_STEPS[index - 1]?.stage.id === GUIDE_STEPS[index].stage.id) get().start(index - 1);
  },
  close: (returnToManual = true) => {
    set({ activeIndex: null });
    if (returnToManual) useAppStore.getState().setActiveView("manual");
  },
}));
