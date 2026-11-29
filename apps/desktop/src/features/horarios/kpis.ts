import type { CeldaVersion } from "../../lib/types";

/**
 * Cálculo ligero de KPIs en el cliente SOLO para mostrar el desglose del grupo visible.
 * La autoridad global de KPIs, gap y violaciones blandas es siempre el solver CP-SAT.
 */
export interface GrupoClientKpis {
  totalHoras: number;
  horasEnBloque2h: number;
  pctBloques2h: number;
  huecosInternos: number;
  sueltasEvitables: number;
  cargaPorDia: number[];
}

export function calcularKpisGrupo(celdasGrupo: CeldaVersion[]): GrupoClientKpis {
  if (celdasGrupo.length === 0) {
    return {
      totalHoras: 0,
      horasEnBloque2h: 0,
      pctBloques2h: 0,
      huecosInternos: 0,
      sueltasEvitables: 0,
      cargaPorDia: [0, 0, 0, 0, 0],
    };
  }

  const byEncDia = new Map<string, Map<number, number[]>>();
  const encHours = new Map<string, number>();
  const dayHours = new Map<number, number[]>();

  for (const c of celdasGrupo) {
    encHours.set(c.encuentro_id, (encHours.get(c.encuentro_id) ?? 0) + 1);
    const encMap = byEncDia.get(c.encuentro_id) ?? new Map<number, number[]>();
    const list = encMap.get(c.dia) ?? [];
    list.push(c.hora);
    encMap.set(c.dia, list);
    byEncDia.set(c.encuentro_id, encMap);

    const dList = dayHours.get(c.dia) ?? [];
    dList.push(c.hora);
    dayHours.set(c.dia, dList);
  }

  let horasEnBloque2h = 0;
  let sueltasEvitables = 0;

  for (const [encId, diaMap] of byEncDia.entries()) {
    let singles = 0;
    for (const hours of diaMap.values()) {
      const sorted = [...hours].sort((a, b) => a - b);
      let run = 1;
      for (let i = 1; i <= sorted.length; i += 1) {
        if (i < sorted.length && sorted[i] === sorted[i - 1] + 1) {
          run += 1;
        } else {
          if (run === 2) horasEnBloque2h += 2;
          else if (run === 1) singles += 1;
          run = 1;
        }
      }
    }
    const hTotal = encHours.get(encId) ?? 0;
    sueltasEvitables += Math.max(0, singles - (hTotal % 2));
  }

  let huecosInternos = 0;
  const cargaPorDia = [0, 0, 0, 0, 0];
  for (let dia = 1; dia <= 5; dia += 1) {
    const hs = [...(dayHours.get(dia) ?? [])].sort((a, b) => a - b);
    cargaPorDia[dia - 1] = hs.length;
    if (hs.length > 0) {
      huecosInternos += hs[hs.length - 1] - hs[0] + 1 - hs.length;
    }
  }

  const totalHoras = celdasGrupo.length;
  return {
    totalHoras,
    horasEnBloque2h,
    pctBloques2h: totalHoras > 0 ? horasEnBloque2h / totalHoras : 0,
    huecosInternos,
    sueltasEvitables,
    cargaPorDia,
  };
}
