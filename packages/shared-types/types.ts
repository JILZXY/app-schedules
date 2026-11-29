/**
 * Tipos compartidos derivados de packages/shared-types/schema.json.
 * Si cambia el contrato, actualizar primero schema.json y luego este archivo.
 */

export type ContratoDocente = "PTC" | "PA";

export type DisponibilidadEntidadTipo = "docente" | "asignatura" | "grupo";

export interface DisponibilidadSlot {
  dia: number;
  hora: number;
  disponible: boolean;
}

export interface Grupo {
  id: string;
  programa: string;
  periodo: string;
  letra: string;
  carga_total: number;
  num_encuentros: number;
}

export interface GrupoInput {
  programa: string;
  periodo: string;
  letra: string;
}

export interface Asignatura {
  id: string;
  nombre: string;
  color: string;
  periodos: number[];
}

export interface AsignaturaInput {
  nombre: string;
  color?: string | null;
  periodos: number[];
}

export interface Docente {
  id: string;
  nombre: string;
  contrato: ContratoDocente;
  correo?: string | null;
  color: string;
  comentarios?: string | null;
  carga_asignada: number;
  slots_disponibles: number;
}

export interface DocenteInput {
  nombre: string;
  contrato: ContratoDocente;
  correo?: string | null;
  color?: string | null;
  comentarios?: string | null;
}

export interface Encuentro {
  id: string;
  grupo_id: string;
  grupo_periodo: string;
  asignatura_id: string;
  asignatura_nombre: string;
  asignatura_color: string;
  asignatura_periodos: number[];
  docente_id: string;
  docente_nombre: string;
  docente_color: string;
  horas_semanales: number;
  periodo_valido: boolean;
  slots_factibles: number;
}

export interface EncuentroInput {
  grupo_id: string;
  asignatura_id: string;
  docente_id: string;
  horas_semanales: number;
  forzar_periodo?: boolean | null;
}

export type ImportTipo =
  | "completo"
  | "encuentros"
  | "docentes_disponibilidad"
  | "grupos"
  | "asignaturas"
  | "docentes";

export interface ImportErrorFila {
  hoja: string;
  fila: number;
  campo: string;
  mensaje: string;
}

export interface ImportHojaPreview {
  tipo_hoja: string;
  hoja: string;
  columnas_archivo: string[];
  mapeo: Record<string, string | null>;
  campos_requeridos: string[];
  campos_opcionales: string[];
  filas_leidas: number;
  filas_validas: number;
  errores: ImportErrorFila[];
  muestra: Record<string, unknown>[];
}

export interface ImportPreviewResult {
  ok: boolean;
  ruta: string;
  formato: string;
  codificacion: string | null;
  separador: string | null;
  hojas_disponibles: string[];
  hojas_preview: ImportHojaPreview[];
  resumen_entidades: {
    grupos: number;
    asignaturas: number;
    docentes: number;
    encuentros: number;
    docentes_sin_disponibilidad: string[];
  };
  errores_bloqueantes: string[];
  advertencias: string[];
  tiene_errores_bloqueantes: boolean;
}

export interface ImportEntityStats {
  nuevos: number;
  actualizados: number;
  sin_cambios: number;
  eliminados: number;
}

export interface ImportExecuteReport {
  grupos: ImportEntityStats;
  asignaturas: ImportEntityStats;
  docentes: ImportEntityStats;
  encuentros: ImportEntityStats;
  disponibilidades_actualizadas: number;
  docentes_pendientes: string[];
  advertencias: string[];
}
