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
  celdas: CeldaVersion[];
  bloqueos: BloqueoCelda[];
  mascarasFe: Record<string, SolverSlot[]>;
  toDia: number;
  toHora: number;
  fromSlot?: { dia: number; hora: number } | null;
}): ValidationOutcome {
  const { encuentro, celdas, bloqueos, mascarasFe, toDia, toHora, fromSlot } =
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
