import type { ReactNode } from "react";
import { useAppStore, type NavSection } from "./store";
import { UpchronosIcon } from "../components/icons";

const DATA_TABS: Array<{ id: NavSection; label: string }> = [
  { id: "grupos", label: "Grupos" },
  { id: "asignaturas", label: "Asignaturas" },
  { id: "docentes", label: "Docentes" },
  { id: "encuentros", label: "Encuentros" },
];
const SCHEDULE_TABS: Array<{ id: NavSection; label: string }> = [
  { id: "horarios", label: "Calendario" },
  { id: "generar", label: "Generar horario" },
  { id: "exportar", label: "Exportar" },
];

export function Workspace({ area, children }: { area: "datos" | "horarios"; children: ReactNode }) {
  const activeView = useAppStore((state) => state.activeView);
  const setActiveView = useAppStore((state) => state.setActiveView);
  const tabs = area === "datos" ? DATA_TABS : SCHEDULE_TABS;
  return (
    <div className="workspace">
      <div className="workspace-toolbar" data-guide={`${area}-navigation`}>
        <nav className="workspace-tabs" aria-label={area === "datos" ? "Vistas de datos" : "Vistas de horarios"}>
          {tabs.map((tab) => (
            <button key={tab.id} type="button" aria-current={activeView === tab.id ? "page" : undefined} className={`workspace-tab ${activeView === tab.id ? "is-active" : ""}`} onClick={() => setActiveView(tab.id)}>
              {tab.label}
            </button>
          ))}
        </nav>
        {area === "datos" && (
          <button type="button" data-guide="open-import" className={`workspace-import ${activeView === "importar" ? "is-active" : ""}`} aria-current={activeView === "importar" ? "page" : undefined} onClick={() => setActiveView(activeView === "importar" ? "datos" : "importar")}>
            <UpchronosIcon name={activeView === "importar" ? "arrow-right-left" : "import"} className="h-4 w-4" />
            {activeView === "importar" ? "Volver a datos" : "Importar datos"}
          </button>
        )}
      </div>
      <div className="workspace-content" key={activeView}>{children}</div>
    </div>
  );
}
