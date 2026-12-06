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
  es_tutoria: boolean;
  grupo_acoplado_id: string | null;
  periodo_valido: boolean;
  slots_factibles: number;
}

export interface EncuentroInput {
  grupo_id: string;
  asignatura_id: string;
  docente_id: string;
  horas_semanales: number;
  es_tutoria?: boolean;
  grupo_acoplado_id?: string | null;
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

export type SolverSlot = [number, number];

export interface SolverEncuentroInput {
  id: string;
  grupo: string;
  asignatura: string;
  docente: string;
  horas: number;
  es_tutoria?: boolean;
  grupo_acoplado_id?: string | null;
  slots_permitidos: SolverSlot[];
}

export interface SolverPesos {
  bloque_1h?: number;
  bloque_3h?: number;
  bloque_4plus?: number;
  hueco?: number;
  hueco_docente?: number;
  balance?: number;
  balance_docente?: number;
}

export interface SolverPin {
  encuentro: string;
  dia: number;
  hora: number;
}

export interface SolverInput {
  encuentros: SolverEncuentroInput[];
  docentes_disponibilidad?: Record<string, SolverSlot[]>;
  pesos?: SolverPesos;
  pins?: SolverPin[];
  prohibidos?: SolverPin[];
  fase1_time_limit_seconds?: number;
  time_limit_seconds?: number;
}

export type SolverEstado = "OPTIMAL" | "FEASIBLE" | "INFEASIBLE" | "ERROR";

export interface SolverCelda {
  encuentro: string;
  dia: number;
  hora: number;
}

export interface SolverConflicto {
  tipo: string;
  entidad: string;
  detalle: string;
  requerido?: number | null;
  disponible?: number | null;
  faltante?: number | null;
}

export interface SolverKpis {
  pct_bloques_2h: number;
  huecos_grupo: number;
  huecos_docente: number;
  sueltas_evitables: number;
  dias_vacios_grupos_completos: number;
  bloques_divididos_por_dia: number;
  total_horas: number;
}

export interface SolverViolacionBlanda {
  tipo: string;
  encuentro?: string | null;
  grupo?: string | null;
  docente?: string | null;
  dia?: number | null;
  detalle: string;
}

export interface SolverOutput {
  estado: SolverEstado;
  gap: number;
  tiempo_segundos: number;
  celdas: SolverCelda[];
  kpis: SolverKpis | null;
  violaciones_blandas: SolverViolacionBlanda[];
  conflictos: SolverConflicto[];
}

export interface GenerarParams {
  nombre_version?: string | null;
  source_version_id?: string | null;
  fase1_time_limit_seconds?: number | null;
  time_limit_seconds?: number | null;
  pesos?: SolverPesos | null;
}

export type BloqueoTipo = "pin" | "prohibido";

export interface BloqueoCelda {
  id: number;
  version_id: string | null;
  encuentro_id: string;
  dia: number;
  hora: number;
  tipo: BloqueoTipo;
}

export interface HorarioVersionResumen {
  id: string;
  nombre: string;
  estado: "borrador" | "publicada" | "archivada";
  creada_en: string;
  solver_estado: string | null;
  gap: number | null;
  kpis: SolverKpis | null;
  violaciones_blandas: SolverViolacionBlanda[];
  total_celdas: number;
}

export interface GenerarResult {
  version: HorarioVersionResumen | null;
  solver_output: SolverOutput;
}

export interface CeldaVersion {
  encuentro_id: string;
  grupo_id: string;
  asignatura_id: string;
  asignatura_nombre: string;
  asignatura_color: string;
  docente_id: string;
  docente_nombre: string;
  docente_color: string;
  es_tutoria: boolean;
  grupo_acoplado_id: string | null;
  dia: number;
  hora: number;
}

export interface HorarioContextoVersion {
  version: HorarioVersionResumen;
  celdas: CeldaVersion[];
  bloqueos: BloqueoCelda[];
  mascaras_fe: Record<string, SolverSlot[]>;
  encuentros: Encuentro[];
}

export type ExportAgrupacion = "grupo" | "docente" | "asignatura" | "encuentros";

export type ExportFormato = "pdf" | "xlsx" | "csv";

export interface ExportRequest {
  version_id?: string | null;
  agrupacion: ExportAgrupacion;
  formato: ExportFormato;
  ruta: string;
  entidad_id?: string | null;
}

export interface ExportResult {
  ok: boolean;
  ruta: string;
  formato: ExportFormato;
  agrupacion: ExportAgrupacion;
  paginas_o_hojas: number;
  total_celdas: number;
  mensaje: string;
}
