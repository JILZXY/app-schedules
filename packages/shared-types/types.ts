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
