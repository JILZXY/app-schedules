import { getContrastTextColor } from "../../lib/colors";
import { DIAS, HORAS, getInitials } from "../../lib/format";
import type { CeldaVersion } from "../../lib/types";

interface HorarioGridProps {
  celdas: CeldaVersion[];
}

export function HorarioGrid({ celdas }: HorarioGridProps) {
  const cellMap = new Map<string, CeldaVersion>();
  const dayBounds = new Map<number, { first: number; last: number }>();

  for (const c of celdas) {
    cellMap.set(`${c.dia}-${c.hora}`, c);
    const cur = dayBounds.get(c.dia);
    if (!cur) {
      dayBounds.set(c.dia, { first: c.hora, last: c.hora });
    } else {
      dayBounds.set(c.dia, {
        first: Math.min(cur.first, c.hora),
        last: Math.max(cur.last, c.hora),
      });
    }
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-[var(--border-soft)] bg-[#faf9f6]">
              <th className="w-32 px-4 py-3 text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                Hora
              </th>
              {DIAS.map(({ dia, nombre }) => (
                <th
                  key={dia}
                  className="min-w-40 border-l border-[var(--border-soft)] px-3 py-3 text-center text-xs font-semibold tracking-wide text-[var(--text-main)] uppercase"
                >
                  {nombre}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {HORAS.map(({ hora, rango }) => (
              <tr
                key={hora}
                className="border-b border-[var(--border-soft)] last:border-b-0"
              >
                <td className="bg-[#faf9f6] px-4 py-2.5 align-middle">
                  <div className="text-xs font-semibold text-[var(--text-main)]">
                    Hora {hora}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {rango}
                  </div>
                </td>
                {DIAS.map(({ dia }) => {
                  const cell = cellMap.get(`${dia}-${hora}`);
                  const bounds = dayBounds.get(dia);
                  const isInternalGap =
                    !cell &&
                    bounds !== undefined &&
                    hora > bounds.first &&
                    hora < bounds.last;

                  return (
                    <td
                      key={`${dia}-${hora}`}
                      className={`h-16 border-l border-[var(--border-soft)] p-1.5 align-middle ${
                        cell ? "bg-white" : "empty-slot-pattern"
                      }`}
                    >
                      {cell ? (
                        <div
                          className="flex h-full w-full flex-col justify-between rounded-xl border border-black/10 px-2.5 py-1.5 shadow-2xs"
                          style={{
                            backgroundColor: cell.asignatura_color,
                            color: getContrastTextColor(cell.asignatura_color),
                          }}
                        >
                          <div className="truncate text-[11px] font-semibold">
                            {cell.asignatura_nombre}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] opacity-85">
                            <span
                              className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-black/15 text-[8px] font-bold"
                              style={{
                                backgroundColor: cell.docente_color,
                                color: getContrastTextColor(cell.docente_color),
                              }}
                            >
                              {getInitials(cell.docente_nombre)}
                            </span>
                            <span className="truncate">
                              {cell.docente_nombre}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`flex h-full w-full items-center justify-center rounded-lg text-[11px] ${
                            isInternalGap
                              ? "border border-dashed border-amber-300 bg-amber-50/50 text-amber-700"
                              : "text-[var(--text-muted)]/60"
                          }`}
                        >
                          {isInternalGap ? "Hueco" : "—"}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
