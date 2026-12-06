import { DIAS, HORAS } from "../../lib/format";
import type { BloqueoCelda, CeldaVersion, Encuentro, SolverSlot } from "../../lib/types";

export interface ValidationOutcome {
  ok: boolean;
  motivo?: string;
}

function diaLabel(dia: number): string {
  return DIAS.find((d) => d.dia === dia)?.nombre ?? `Día ${dia}`;
}

function horaLabel(hora: number): string {
  return HORAS.find((h) => h.hora === hora)?.rango ?? `H${hora}`;
}

/**
 * Validación en caliente en el cliente contra H1/H2/H3/H4, pins y bloqueos
 * con los datos que ya tiene cargados HorarioContextoVersion.
 */
export function validarMovimientoEnCliente(params: {
  encuentro: Encuentro;
  encuentros: Encuentro[];
  celdas: CeldaVersion[];
  bloqueos: BloqueoCelda[];
  mascarasFe: Record<string, SolverSlot[]>;
  toDia: number;
  toHora: number;
  fromSlot?: { dia: number; hora: number } | null;
}): ValidationOutcome {
  const { encuentro, encuentros, celdas, bloqueos, mascarasFe, toDia, toHora, fromSlot } =
    params;

  if (fromSlot && fromSlot.dia === toDia && fromSlot.hora === toHora) {
    return { ok: true };
  }

  // Pin impide mover desde origen
  if (fromSlot) {
    const pinnedOrigin = bloqueos.some(
      (b) =>
        b.encuentro_id === encuentro.id &&
        b.dia === fromSlot.dia &&
        b.hora === fromSlot.hora &&
        b.tipo === "pin",
    );
    if (pinnedOrigin) {
      return {
        ok: false,
        motivo: `La celda está fijada (pin) en ${diaLabel(fromSlot.dia)} ${horaLabel(fromSlot.hora)}. Quita el pin antes de moverla.`,
      };
    }
  } else {
    // Colocar desde paleta: validar H1 (no exceder horas semanales)
    const colocadas = celdas.filter((c) => c.encuentro_id === encuentro.id).length;
    if (colocadas >= encuentro.horas_semanales) {
      return {
        ok: false,
        motivo: `H1 (cobertura): '${encuentro.asignatura_nombre}' ya tiene sus ${encuentro.horas_semanales} h colocadas en ${encuentro.grupo_id}.`,
      };
    }
  }

  // H4: verificar máscara F_e
  if (!encuentro.periodo_valido) {
    return {
      ok: false,
      motivo: `H4: '${encuentro.asignatura_nombre}' no corresponde al periodo del grupo ${encuentro.grupo_id}.`,
    };
  }
  const mask = mascarasFe[encuentro.id] ?? [];
  const allowedFe = mask.some(([d, h]) => d === toDia && h === toHora);
  if (!allowedFe) {
    return {
      ok: false,
      motivo: `H4 (disponibilidad F_e): ${diaLabel(toDia)} ${horaLabel(toHora)} no está disponible para ${encuentro.asignatura_nombre} / ${encuentro.docente_nombre} / ${encuentro.grupo_id}.`,
    };
  }

  // Slot prohibido para este encuentro
  const isProhibited = bloqueos.some(
    (b) =>
      b.encuentro_id === encuentro.id &&
      b.dia === toDia &&
      b.hora === toHora &&
      b.tipo === "prohibido",
  );
  if (isProhibited) {
    return {
      ok: false,
      motivo: `Slot bloqueado (x[e,t]=0): '${encuentro.asignatura_nombre}' tiene bloqueado ${diaLabel(toDia)} ${horaLabel(toHora)}.`,
    };
  }

  // H12: el encuentro y el grupo anfitrión no pueden ocupar el mismo slot.
  const relationConflict = celdas.find((cell) => {
    if (
      cell.dia !== toDia ||
      cell.hora !== toHora ||
      cell.encuentro_id === encuentro.id ||
      (fromSlot &&
        cell.encuentro_id === encuentro.id &&
        cell.dia === fromSlot.dia &&
        cell.hora === fromSlot.hora)
    ) {
      return false;
    }
    const other = encuentros.find((item) => item.id === cell.encuentro_id);
    if (!other) return false;
    return (
      encuentro.grupo_acoplado_id === cell.grupo_id ||
      encuentro.grupo_id === other.grupo_acoplado_id ||
      (encuentro.grupo_acoplado_id !== null &&
        encuentro.grupo_acoplado_id === other.grupo_acoplado_id)
    );
  });
  if (relationConflict) {
    return {
      ok: false,
      motivo: `H12 (acoplamiento): el grupo anfitrión u otro acople ya tiene clase en ${diaLabel(toDia)} ${horaLabel(toHora)}.`,
    };
  }

  // H2: choque de grupo en destino
  const choqueGrupo = celdas.find(
    (c) =>
      c.grupo_id === encuentro.grupo_id &&
      c.dia === toDia &&
      c.hora === toHora &&
      !(
        fromSlot &&
        c.encuentro_id === encuentro.id &&
        c.dia === fromSlot.dia &&
        c.hora === fromSlot.hora
      ),
  );
  if (choqueGrupo) {
    return {
      ok: false,
      motivo: `H2 (choque de grupo): ${encuentro.grupo_id} ya tiene '${choqueGrupo.asignatura_nombre}' en ${diaLabel(toDia)} ${horaLabel(toHora)}.`,
    };
  }

  // H11: valida todas las tutorías del día con la ocupación resultante.
  const dayClasses = celdas
    .filter((cell) => {
      if (cell.grupo_id !== encuentro.grupo_id || cell.dia !== toDia) {
        return false;
      }
      return !(
        fromSlot?.dia === toDia &&
        cell.encuentro_id === encuentro.id &&
        cell.hora === fromSlot.hora
      );
    })
    .map((cell) => ({ encuentro_id: cell.encuentro_id, hora: cell.hora }));
  dayClasses.push({ encuentro_id: encuentro.id, hora: toHora });
  const dayHasInvalidTutoria = dayClasses.some((candidate) => {
    const candidateMeeting = encuentros.find(
      (item) => item.id === candidate.encuentro_id,
    );
    return (
      candidateMeeting?.es_tutoria === true &&
      (!dayClasses.some(
        (other) =>
          other.encuentro_id !== candidate.encuentro_id &&
          other.hora < candidate.hora,
      ) ||
        !dayClasses.some(
          (other) =>
            other.encuentro_id !== candidate.encuentro_id &&
            other.hora > candidate.hora,
        ))
    );
  });
  if (dayHasInvalidTutoria) {
    return {
      ok: false,
      motivo: "La tutoría no puede ser la primera ni la última clase del día",
    };
  }

  if (fromSlot && fromSlot.dia !== toDia) {
    const sourceDayClasses = celdas
      .filter(
        (cell) =>
          cell.grupo_id === encuentro.grupo_id &&
          cell.dia === fromSlot.dia &&
          !(cell.encuentro_id === encuentro.id && cell.hora === fromSlot.hora),
      )
      .map((cell) => ({ encuentro_id: cell.encuentro_id, hora: cell.hora }));
    const sourceInvalid = sourceDayClasses.some((candidate) => {
      const candidateMeeting = encuentros.find(
        (item) => item.id === candidate.encuentro_id,
      );
      return (
        candidateMeeting?.es_tutoria === true &&
        (!sourceDayClasses.some(
          (other) =>
            other.encuentro_id !== candidate.encuentro_id &&
            other.hora < candidate.hora,
        ) ||
          !sourceDayClasses.some(
            (other) =>
              other.encuentro_id !== candidate.encuentro_id &&
              other.hora > candidate.hora,
          ))
      );
    });
    if (sourceInvalid) {
      return {
        ok: false,
        motivo: "La tutoría no puede ser la primera ni la última clase del día",
      };
    }
  }

  // H3: choque de docente en destino
  const choqueDocente = celdas.find(
    (c) =>
      c.docente_id === encuentro.docente_id &&
      c.dia === toDia &&
      c.hora === toHora &&
      !(
        fromSlot &&
        c.encuentro_id === encuentro.id &&
        c.dia === fromSlot.dia &&
        c.hora === fromSlot.hora
      ),
  );
  if (choqueDocente) {
    return {
      ok: false,
      motivo: `H3 (choque de docente): ${encuentro.docente_nombre} ya imparte '${choqueDocente.asignatura_nombre}' a ${choqueDocente.grupo_id} en ${diaLabel(toDia)} ${horaLabel(toHora)}.`,
    };
  }

  return { ok: true };
}
