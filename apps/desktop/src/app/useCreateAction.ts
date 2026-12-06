import { useEffect } from "react";
import { useAppStore } from "./store";

export function useCreateAction(view: "grupos" | "asignaturas" | "docentes", ready: boolean, open: () => void) {
  const intent = useAppStore((state) => state.creationIntent);
  useEffect(() => {
    if (ready && intent === view) {
      open();
      useAppStore.getState().clearCreationIntent();
    }
  }, [intent, view, ready, open]);
}
