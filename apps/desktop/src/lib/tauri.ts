import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import type {
  Asignatura,
  AsignaturaInput,
  BloqueoTipo,
  ArchivoDetalle,
  ArchivoResumen,
  CeldaVersion,
  DisponibilidadEntidadTipo,
  DisponibilidadSlot,
  Docente,
  DocenteInput,
  Encuentro,
  EncuentroInput,
  ExportFormato,
  ExportRequest,
  ExportResult,
  GenerarParams,
  GenerarResult,
  Grupo,
  GrupoInput,
  HorarioContextoVersion,
  HorarioVersionResumen,
  ImportExecuteReport,
  ImportPreviewResult,
  ImportTipo,
} from "./types";

/**
 * Único punto de entrada en el frontend para invocar comandos Tauri.
 * Ningún otro archivo de src/ debe importar directamente desde @tauri-apps/api.
 */
export function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    "__TAURI_INTERNALS__" in (window as unknown as Record<string, unknown>)
  );
}

const EMPTY_BROWSER_LISTS = new Set([
  "list_grupos", "list_asignaturas", "list_docentes", "list_encuentros",
  "list_versiones_horario", "list_archivos", "get_celdas_version",
  "get_disponibilidad", "get_mascara_encuentro",
]);

export async function invokeCommand<T>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<T> {
  if (!isTauriRuntime()) {
    // A browser renders the empty interface; only the desktop reads actual data.
    if (EMPTY_BROWSER_LISTS.has(cmd)) return [] as T;
    if (cmd === "bulk_delete_count") return 0 as T;
    throw new Error("No se pudo realizar la acción.");
  }

  return invoke<T>(cmd, args);
}

export async function subscribeFileDrop(
  onDropPaths: (paths: string[]) => void,
  onHoverChange?: (hovering: boolean) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const unlisten = await getCurrentWebview().onDragDropEvent((event) => {
    if (event.payload.type === "enter" || event.payload.type === "over") {
      onHoverChange?.(true);
    } else if (event.payload.type === "leave") {
      onHoverChange?.(false);
    } else if (event.payload.type === "drop") {
      onHoverChange?.(false);
      if (event.payload.paths.length > 0) {
        onDropPaths(event.payload.paths);
      }
    }
  });
  return unlisten;
}

// Grupos
export function listGrupos(periodo?: string): Promise<Grupo[]> {
  return invokeCommand<Grupo[]>("list_grupos", {
    periodo: periodo && periodo.trim() ? periodo : null,
  });
}

export function createGrupo(input: GrupoInput): Promise<Grupo> {
  return invokeCommand<Grupo>("create_grupo", { input });
}

export function updateGrupo(id: string, input: GrupoInput): Promise<Grupo> {
  return invokeCommand<Grupo>("update_grupo", { id, input });
}

export function deleteGrupo(id: string): Promise<void> {
  return invokeCommand<void>("delete_grupo", { id });
}

// Asignaturas
export function listAsignaturas(periodo?: number | null): Promise<Asignatura[]> {
  return invokeCommand<Asignatura[]>("list_asignaturas", {
    periodo: periodo ?? null,
  });
}

export function createAsignatura(input: AsignaturaInput): Promise<Asignatura> {
  return invokeCommand<Asignatura>("create_asignatura", { input });
}

export function updateAsignatura(
  id: string,
  input: AsignaturaInput,
): Promise<Asignatura> {
  return invokeCommand<Asignatura>("update_asignatura", { id, input });
}

export function deleteAsignatura(id: string): Promise<void> {
  return invokeCommand<void>("delete_asignatura", { id });
}

// Docentes
export function listDocentes(): Promise<Docente[]> {
  return invokeCommand<Docente[]>("list_docentes");
}

export function createDocente(input: DocenteInput): Promise<Docente> {
  return invokeCommand<Docente>("create_docente", { input });
}

export function updateDocente(id: string, input: DocenteInput): Promise<Docente> {
  return invokeCommand<Docente>("update_docente", { id, input });
}

export function deleteDocente(id: string): Promise<void> {
  return invokeCommand<void>("delete_docente", { id });
}

// Encuentros
export function listEncuentros(grupoId?: string): Promise<Encuentro[]> {
  return invokeCommand<Encuentro[]>("list_encuentros", {
    grupoId: grupoId && grupoId.trim() ? grupoId : null,
  });
}

export function createEncuentro(input: EncuentroInput): Promise<Encuentro> {
  return invokeCommand<Encuentro>("create_encuentro", { input });
}

export function updateEncuentro(
  id: string,
  input: EncuentroInput,
): Promise<Encuentro> {
  return invokeCommand<Encuentro>("update_encuentro", { id, input });
}

export function deleteEncuentro(id: string): Promise<void> {
  return invokeCommand<void>("delete_encuentro", { id });
}

export function bulkDelete(apartado: "docentes" | "asignaturas" | "grupos" | "encuentros" | "disponibilidad" | "versiones" | "global"): Promise<number> {
  return invokeCommand<number>("bulk_delete", { apartado });
}

export function bulkDeleteCount(apartado: "docentes" | "asignaturas" | "grupos" | "encuentros" | "disponibilidad" | "versiones" | "global"): Promise<number> {
  return invokeCommand<number>("bulk_delete_count", { apartado });
}

export function listArchivos(): Promise<ArchivoResumen[]> {
  return invokeCommand<ArchivoResumen[]>("list_archivos");
}

export function archivarCuatrimestre(nombre: string): Promise<ArchivoResumen> {
  return invokeCommand<ArchivoResumen>("archivar_cuatrimestre", { nombre });
}

export function limpiarActivoArchivado(archivoId: string): Promise<number> {
  return invokeCommand<number>("limpiar_activo_archivado", { archivoId });
}

export function getArchivoDetalle(archivoId: string): Promise<ArchivoDetalle> {
  return invokeCommand<ArchivoDetalle>("get_archivo_detalle", { archivoId });
}

export function restaurarArchivo(archivoId: string): Promise<HorarioVersionResumen> {
  return invokeCommand<HorarioVersionResumen>("restaurar_archivo", { archivoId });
}

export function exportarArchivo(
  archivoId: string,
  request: ExportRequest,
): Promise<ExportResult> {
  return invokeCommand<ExportResult>("exportar_archivo", { archivoId, request });
}

// Disponibilidad y máscara F_e
export function getDisponibilidad(
  entidadTipo: DisponibilidadEntidadTipo,
  entidadId: string,
): Promise<DisponibilidadSlot[]> {
  return invokeCommand<DisponibilidadSlot[]>("get_disponibilidad", {
    entidadTipo,
    entidadId,
  });
}

export function saveDisponibilidad(
  entidadTipo: DisponibilidadEntidadTipo,
  entidadId: string,
  slots: DisponibilidadSlot[],
): Promise<DisponibilidadSlot[]> {
  return invokeCommand<DisponibilidadSlot[]>("save_disponibilidad", {
    entidadTipo,
    entidadId,
    slots,
  });
}

export function getMascaraEncuentro(
  encuentroId: string,
): Promise<DisponibilidadSlot[]> {
  return invokeCommand<DisponibilidadSlot[]>("get_mascara_encuentro", {
    encuentroId,
  });
}

// Importación .xlsx / .csv
export interface ImportInspectRequest {
  ruta: string;
  tipo: ImportTipo;
  hoja?: string | null;
  hoja_encuentros?: string | null;
  hoja_disponibilidad?: string | null;
  mapeos?: Record<string, Record<string, string | null>> | null;
}

export function pickImportFile(): Promise<string | null> {
  return invokeCommand<string | null>("pick_import_file");
}

export function pickSaveTemplateFile(
  defaultName: string,
  formato: "xlsx" | "csv",
): Promise<string | null> {
  return invokeCommand<string | null>("pick_save_template_file", {
    defaultName,
    formato,
  });
}

export function previewImportacion(
  request: ImportInspectRequest,
): Promise<ImportPreviewResult> {
  return invokeCommand<ImportPreviewResult>("preview_importacion", { request });
}

export function ejecutarImportacion(
  request: ImportInspectRequest,
): Promise<ImportExecuteReport> {
  return invokeCommand<ImportExecuteReport>("ejecutar_importacion", { request });
}

export function generarPlantillaImportacion(
  tipo: ImportTipo,
  formato: "xlsx" | "csv",
  rutaDestino: string,
): Promise<string> {
  return invokeCommand<string>("generar_plantilla_importacion", {
    tipo,
    formato,
    rutaDestino,
  });
}

// Generación de horarios (CP-SAT)
export function generarHorario(params?: GenerarParams): Promise<GenerarResult> {
  return invokeCommand<GenerarResult>("generar_horario", {
    params: params ?? {},
  });
}

export function listVersionesHorario(): Promise<HorarioVersionResumen[]> {
  return invokeCommand<HorarioVersionResumen[]>("list_versiones_horario");
}

export function deleteHorarioVersion(versionId: string): Promise<void> {
  return invokeCommand<void>("delete_horario_version", { versionId });
}

export function getCeldasVersion(versionId: string): Promise<CeldaVersion[]> {
  return invokeCommand<CeldaVersion[]>("get_celdas_version", { versionId });
}

// Edición estilo aSc y versiones
export function getHorarioVersion(
  versionId: string,
): Promise<HorarioContextoVersion> {
  return invokeCommand<HorarioContextoVersion>("get_horario_version", {
    versionId,
  });
}

export function crearBorradorVacio(
  nombre?: string | null,
): Promise<HorarioVersionResumen> {
  return invokeCommand<HorarioVersionResumen>("crear_borrador_vacio", {
    nombre: nombre ?? null,
  });
}

export function colocarCelda(
  versionId: string,
  encuentroId: string,
  dia: number,
  hora: number,
): Promise<HorarioContextoVersion> {
  return invokeCommand<HorarioContextoVersion>("colocar_celda", {
    versionId,
    encuentroId,
    dia,
    hora,
  });
}

export function moverCelda(
  versionId: string,
  encuentroId: string,
  fromDia: number,
  fromHora: number,
  toDia: number,
  toHora: number,
): Promise<HorarioContextoVersion> {
  return invokeCommand<HorarioContextoVersion>("mover_celda", {
    versionId,
    encuentroId,
    fromDia,
    fromHora,
    toDia,
    toHora,
  });
}

export function quitarCelda(
  versionId: string,
  encuentroId: string,
  dia: number,
  hora: number,
): Promise<HorarioContextoVersion> {
  return invokeCommand<HorarioContextoVersion>("quitar_celda", {
    versionId,
    encuentroId,
    dia,
    hora,
  });
}

export function setBloqueoCelda(
  versionId: string,
  encuentroId: string,
  dia: number,
  hora: number,
  tipo: BloqueoTipo | null,
): Promise<HorarioContextoVersion> {
  return invokeCommand<HorarioContextoVersion>("set_bloqueo_celda", {
    versionId,
    encuentroId,
    dia,
    hora,
    tipo,
  });
}

export function publicarVersion(
  versionId: string,
): Promise<HorarioVersionResumen> {
  return invokeCommand<HorarioVersionResumen>("publicar_version", {
    versionId,
  });
}

export function restaurarVersion(
  versionId: string,
  nombreNuevo?: string | null,
): Promise<HorarioVersionResumen> {
  return invokeCommand<HorarioVersionResumen>("restaurar_version", {
    versionId,
    nombreNuevo: nombreNuevo ?? null,
  });
}

export function pickExportFile(
  defaultName: string,
  formato: ExportFormato,
): Promise<string | null> {
  return invokeCommand<string | null>("pick_export_file", {
    defaultName,
    formato,
  });
}

export function exportarHorario(
  request: ExportRequest,
): Promise<ExportResult> {
  return invokeCommand<ExportResult>("exportar_horario", { request });
}
