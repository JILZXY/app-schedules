import { Check, X } from "lucide-react";
import { DIAS, HORAS } from "../lib/format";
import type { DisponibilidadSlot } from "../lib/types";

interface DisponibilidadGridProps {
  slots: DisponibilidadSlot[];
  readOnly?: boolean;
  onToggleSlot?: (dia: number, hora: number) => void;
  onToggleDia?: (dia: number) => void;
  onToggleHora?: (hora: number) => void;
}

export function DisponibilidadGrid({
  slots,
  readOnly = false,
  onToggleSlot,
  onToggleDia,
  onToggleHora,
}: DisponibilidadGridProps) {
  const slotMap = new Map<string, boolean>();
  for (const s of slots) {
    slotMap.set(`${s.dia}-${s.hora}`, s.disponible);
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--border-soft)] bg-white">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-[var(--border-soft)] bg-[#faf9f6]">
            <th className="w-28 px-3 py-2 text-left text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
              Hora
            </th>
            {DIAS.map(({ dia, corto, nombre }) => (
              <th
                key={dia}
                className="border-l border-[var(--border-soft)] px-2 py-2 text-center"
              >
                {readOnly || !onToggleDia ? (
                  <span className="text-[11px] font-semibold text-[var(--text-main)] uppercase">
                    {corto}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onToggleDia(dia)}
                    title={`Alternar todo ${nombre}`}
                    className="w-full cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[var(--text-main)] uppercase hover:bg-[var(--bg-app)]"
                  >
                    {corto}
                  </button>
                )}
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
              <td className="bg-[#faf9f6] px-3 py-1.5">
                {readOnly || !onToggleHora ? (
                  <div>
                    <div className="font-semibold text-[var(--text-main)]">
                      H{hora}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {rango}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onToggleHora(hora)}
                    title={`Alternar toda la hora ${rango}`}
                    className="w-full cursor-pointer rounded-md px-1 py-0.5 text-left hover:bg-[var(--bg-app)]"
                  >
                    <div className="font-semibold text-[var(--text-main)]">
                      H{hora}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {rango}
                    </div>
                  </button>
                )}
              </td>
              {DIAS.map(({ dia, nombre }) => {
                const isAvailable = slotMap.get(`${dia}-${hora}`) ?? false;
                return (
                  <td
                    key={`${dia}-${hora}`}
                    className="border-l border-[var(--border-soft)] p-1 text-center"
                  >
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => onToggleSlot?.(dia, hora)}
                      title={`${nombre} ${rango}: ${
                        isAvailable ? "Disponible" : "No disponible"
                      }`}
                      aria-label={`${nombre} ${rango} ${
                        isAvailable ? "Disponible" : "No disponible"
                      }`}
                      className={`flex h-8 w-full items-center justify-center rounded-lg border text-[11px] font-medium transition-colors ${
                        readOnly ? "cursor-default" : "cursor-pointer"
                      } ${
                        isAvailable
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : "empty-slot-pattern border-[var(--border-soft)] text-[var(--text-muted)]/60 hover:bg-[#faf9f6]"
                      }`}
                    >
                      {isAvailable ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <X className="h-3 w-3 opacity-50" />
                      )}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
