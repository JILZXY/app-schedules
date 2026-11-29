import {
  AsignaturasView,
  DocentesView,
  GruposView,
} from "../features/datos";
import { DisponibilidadEditor, MascaraEncuentroModal } from "../features/disponibilidad";
import { ExportarView } from "../features/exportar";
import { GenerarView } from "../features/generar";
import { HorariosView } from "../features/horarios";
import { ImportarView } from "../features/importar";
import { InicioView } from "../features/inicio";
import { useAppStore } from "./store";

export function AppRouter() {
  const activeView = useAppStore((state) => state.activeView);

  if (activeView === "inicio") {
    return <InicioView />;
  }

  if (activeView === "horarios") {
    return <HorariosView />;
  }

  if (activeView === "grupos") {
    return (
      <GruposView
        renderDisponibilidad={(props) => <DisponibilidadEditor {...props} />}
        renderMascaraEncuentro={(props) => <MascaraEncuentroModal {...props} />}
      />
    );
  }

  if (activeView === "asignaturas") {
    return (
      <AsignaturasView
        renderDisponibilidad={(props) => <DisponibilidadEditor {...props} />}
      />
    );
  }

  if (activeView === "docentes") {
    return (
      <DocentesView
        renderDisponibilidad={(props) => <DisponibilidadEditor {...props} />}
      />
    );
  }

  if (activeView === "importar") {
    return <ImportarView />;
  }

  if (activeView === "exportar") {
    return <ExportarView />;
  }

  return <GenerarView />;
}
