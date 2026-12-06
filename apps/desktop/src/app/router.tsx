import { AsignaturasView, DocentesView, GruposView } from "../features/datos";
import { DisponibilidadEditor, MascaraEncuentroModal } from "../features/disponibilidad";
import { ExportarView } from "../features/exportar";
import { GenerarView } from "../features/generar";
import { HorariosView } from "../features/horarios";
import { ImportarView } from "../features/importar";
import { InicioView } from "../features/inicio";
import { ManualView } from "../features/manual/ManualView";
import { ArchivosView } from "../features/archivos/ArchivosView";
import { useAppStore } from "./store";
import { getMainSection } from "./navigation";
import { Workspace } from "./Workspace";

export function AppRouter() {
  const activeView = useAppStore((state) => state.activeView);
  const area = getMainSection(activeView);

  if (area === "datos") {
    return (
      <Workspace area="datos">
        {activeView === "importar" ? <ImportarView />
          : activeView === "asignaturas" ? <AsignaturasView renderDisponibilidad={(props) => <DisponibilidadEditor {...props} />} />
          : activeView === "docentes" ? <DocentesView renderDisponibilidad={(props) => <DisponibilidadEditor {...props} />} />
          : <GruposView mode={activeView === "encuentros" ? "encuentros" : "grupos"} renderDisponibilidad={(props) => <DisponibilidadEditor {...props} />} renderMascaraEncuentro={(props) => <MascaraEncuentroModal {...props} />} />}
      </Workspace>
    );
  }
  if (area === "horarios") {
    return <Workspace area="horarios">{activeView === "generar" ? <GenerarView /> : activeView === "exportar" ? <ExportarView /> : <HorariosView />}</Workspace>;
  }
  if (activeView === "manual") return <ManualView />;
  if (activeView === "archivos") return <ArchivosView />;
  return <InicioView />;
}
