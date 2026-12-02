export type {
  Asignatura,
  AsignaturaInput,
  BloqueoCelda,
  BloqueoTipo,
  CeldaVersion,
  ContratoDocente,
  DisponibilidadEntidadTipo,
  DisponibilidadSlot,
  Docente,
  DocenteInput,
  Encuentro,
  EncuentroInput,
  ExportAgrupacion,
  ExportFormato,
  ExportRequest,
  ExportResult,
  GenerarParams,
  GenerarResult,
  Grupo,
  GrupoInput,
  HorarioContextoVersion,
  HorarioVersionResumen,
  ImportEntityStats,
  ImportErrorFila,
  ImportExecuteReport,
  ImportHojaPreview,
  ImportPreviewResult,
  ImportTipo,
  SolverCelda,
  SolverConflicto,
  SolverEncuentroInput,
  SolverEstado,
  SolverInput,
  SolverKpis,
  SolverOutput,
  SolverPesos,
  SolverPin,
  SolverSlot,
  SolverViolacionBlanda,
} from "../../../../packages/shared-types/types";

import type {
  HorarioContextoVersion,
  HorarioVersionResumen,
} from "../../../../packages/shared-types/types";

export interface ArchivoResumen {
  id: string;
  fecha_archivo: string;
  grupos: number;
  encuentros: number;
  horas: number;
  version_publicada: HorarioVersionResumen | null;
}

export interface ArchivoDetalle {
  archivo: ArchivoResumen;
  horario: HorarioContextoVersion | null;
}
