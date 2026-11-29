import { invoke } from "@tauri-apps/api/core";
import type {
  Asignatura,
  AsignaturaInput,
  DisponibilidadEntidadTipo,
  DisponibilidadSlot,
  Docente,
  DocenteInput,
  Encuentro,
  EncuentroInput,
  Grupo,
  GrupoInput,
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

export async function invokeCommand<T>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<T> {
  return invoke<T>(cmd, args);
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
