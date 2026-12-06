import type { NavSection } from "./store";

export type MainSection = "inicio" | "datos" | "horarios" | "archivos" | "manual";
export const MAIN_LABELS: Record<MainSection, string> = {
  inicio: "Inicio", datos: "Datos", horarios: "Horarios", archivos: "Archivos", manual: "Manual",
};

export function getMainSection(view: NavSection): MainSection {
  if (["datos", "grupos", "asignaturas", "docentes", "encuentros", "importar"].includes(view)) return "datos";
  if (view === "generar" || view === "exportar") return "horarios";
  return view as MainSection;
}
