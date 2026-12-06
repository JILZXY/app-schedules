import { useDraggable, useDroppable } from "@dnd-kit/core";
import type { CSSProperties } from "react";
import { Ban, Pin } from "../../components/icons";
import { getContrastTextColor } from "../../lib/colors";
import { DIAS, HORAS, getInitials } from "../../lib/format";
import type { BloqueoCelda, CeldaVersion } from "../../lib/types";

export type HorarioViewMode = "grupo" | "docente" | "asignatura";

interface HorarioGridProps {
  mode: HorarioViewMode;
  celdas: CeldaVersion[];
  acoples?: Array<{ dia: number; hora: number; etiqueta: string }>;
  bloqueos?: BloqueoCelda[];
  editable: boolean;
  selectedSlot: { dia: number; hora: number } | null;
  pendingClickMode: boolean;
  onSelectSlot: (dia: number, hora: number, cell: CeldaVersion | null) => void;
  getHoverConflict?: (dia: number, hora: number) => string | null;
}

export function HorarioGrid({
  mode,
  celdas,
  acoples = [],
  bloqueos = [],
  editable,
  selectedSlot,
  pendingClickMode,
  onSelectSlot,
  getHoverConflict,
}: HorarioGridProps) {
  const cellMap = new Map<string, CeldaVersion[]>();
  const dayBounds = new Map<number, { first: number; last: number }>();

  for (const c of celdas) {
    const key = `${c.dia}-${c.hora}`;
    const list = cellMap.get(key) ?? [];
    list.push(c);
    cellMap.set(key, list);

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
      <div data-guide="schedule-grid" className="horario-grid-scroll overflow-x-auto">
        <table className="w-full table-fixed border-collapse text-left">
          <colgroup>
            <col style={{ width: "12%" }} />
            {DIAS.map(({ dia }) => (
              <col key={dia} style={{ width: "17.6%" }} />
            ))}
          </colgroup>
          <thead>
            <tr className="border-b border-[var(--border-soft)] bg-[#faf9f6]">
              <th className="px-3 py-3 text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                Hora
              </th>
              {DIAS.map(({ dia, nombre }) => (
                <th
                  key={dia}
                  className="border-l border-[var(--border-soft)] px-2 py-3 text-center text-xs font-semibold tracking-wide text-[var(--text-main)] uppercase"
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
                  const list = cellMap.get(`${dia}-${hora}`) ?? [];
                  const primary = list[0] ?? null;
                  const acopleNotes = acoples.filter(
                    (mark) => mark.dia === dia && mark.hora === hora,
                  );
                  const bounds = dayBounds.get(dia);
                  const isInternalGap =
                    !primary &&
                    bounds !== undefined &&
                    hora > bounds.first &&
                    hora < bounds.last;

                  const isSelected =
                    selectedSlot?.dia === dia && selectedSlot.hora === hora;

                  const isPinned =
                    mode === "grupo" &&
                    primary !== null &&
                    bloqueos.some(
                      (b) =>
                        b.encuentro_id === primary.encuentro_id &&
                        b.dia === dia &&
                        b.hora === hora &&
                        b.tipo === "pin",
                    );

                  const prohibitedCount =
                    mode === "grupo"
                      ? bloqueos.filter(
                          (b) =>
                            b.dia === dia &&
                            b.hora === hora &&
                            b.tipo === "prohibido",
                        ).length
                      : 0;

                  const conflictHint = getHoverConflict
                    ? getHoverConflict(dia, hora)
                    : null;

                  return (
                    <SlotCell
                      key={`${dia}-${hora}`}
                      animationDelayMs={Math.round(((hora - 1) * 5 + dia - 1) * 150 / 39)}
                      mode={mode}
                      dia={dia}
                      hora={hora}
                      cells={list}
                      acopleNotes={acopleNotes.map((mark) => mark.etiqueta)}
                      editable={editable && mode === "grupo"}
                      isInternalGap={isInternalGap}
                      isSelected={isSelected}
                      isPinned={isPinned}
                      prohibitedCount={prohibitedCount}
                      pendingClickMode={pendingClickMode}
                      conflictHint={conflictHint}
                      onSelect={() => onSelectSlot(dia, hora, primary)}
                    />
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

function SlotCell({
  mode,
  animationDelayMs,
  dia,
  hora,
  cells,
  acopleNotes,
  editable,
  isInternalGap,
  isSelected,
  isPinned,
  prohibitedCount,
  pendingClickMode,
  conflictHint,
  onSelect,
}: {
  mode: HorarioViewMode;
  animationDelayMs: number;
  dia: number;
  hora: number;
  cells: CeldaVersion[];
  acopleNotes: string[];
  editable: boolean;
  isInternalGap: boolean;
  isSelected: boolean;
  isPinned: boolean;
  prohibitedCount: number;
  pendingClickMode: boolean;
  conflictHint: string | null;
  onSelect: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `slot:${dia}:${hora}`,
    disabled: !editable,
    data: { dia, hora },
  });

  const primary = cells[0] ?? null;

  let dropRingClass = "";
  if (isOver && editable) {
    dropRingClass = conflictHint
      ? "ring-2 ring-rose-500 bg-rose-50"
      : "ring-2 ring-emerald-500 bg-emerald-50";
  } else if (isSelected) {
    dropRingClass = "ring-2 ring-[var(--navy-primary)]";
  } else if (pendingClickMode && editable) {
    dropRingClass = conflictHint
      ? "bg-rose-50/35"
      : "hover:ring-2 hover:ring-[var(--navy-primary)]/50";
  }

  return (
    <td
      ref={setNodeRef}
      onClick={onSelect}
      title={conflictHint ?? undefined}
      style={{ "--stagger-delay": `${animationDelayMs}ms` } as CSSProperties}
      className={`motion-grid-cell h-16 border-l border-[var(--border-soft)] p-1.5 align-middle transition-colors ${
        primary ? "bg-white" : "empty-slot-pattern"
      } ${editable ? "cursor-pointer" : "cursor-default"} ${dropRingClass}`}
    >
      {primary ? (
        <div className="flex flex-col gap-1">
          {cells.map((cell, idx) => (
            <DraggableCellCard
              key={`${cell.encuentro_id}-${idx}`}
              mode={mode}
              cell={cell}
              editable={editable && !isPinned}
              isPinned={isPinned && idx === 0}
            />
          ))}
          {acopleNotes.map((note) => (
            <span
              key={note}
              className="truncate rounded-md border border-sky-200 bg-sky-50/70 px-2 py-0.5 text-[9px] text-sky-700"
              title={note}
            >
              {note}
            </span>
          ))}
        </div>
      ) : (
        <div
          className={`flex h-full w-full items-center justify-center gap-1 rounded-lg text-[11px] ${
            isInternalGap
              ? "border border-dashed border-amber-300 bg-amber-50/50 text-amber-700"
              : "text-[var(--text-muted)]/60"
          }`}
        >
          {prohibitedCount > 0 && (
            <Ban
              className="h-3.5 w-3.5 text-rose-500"
              aria-label="Tiene bloqueos en este slot"
            />
          )}
          {acopleNotes.length > 0 ? (
            <span className="flex flex-col gap-0.5 text-[9px] leading-tight text-sky-700">
              {acopleNotes.map((note) => (
                <span key={note} className="truncate" title={note}>
                  {note}
                </span>
              ))}
            </span>
          ) : (
            <span>{isInternalGap ? "Hueco" : "—"}</span>
          )}
        </div>
      )}
    </td>
  );
}

function DraggableCellCard({
  mode,
  cell,
  editable,
  isPinned,
}: {
  mode: HorarioViewMode;
  cell: CeldaVersion;
  editable: boolean;
  isPinned: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: `cell:${cell.encuentro_id}:${cell.dia}:${cell.hora}`,
      disabled: !editable,
      data: {
        kind: "cell",
        encuentroId: cell.encuentro_id,
        fromDia: cell.dia,
        fromHora: cell.hora,
      },
    });

  // Regla visual de 04-interfaz.md:
  // En vista por grupo / asignatura => color de la asignatura.
  // En vista por docente => color del docente.
  const cardColor =
    mode === "docente" ? cell.docente_color : cell.asignatura_color;

  const style = {
    ...(transform
      ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
      : {}),
    backgroundColor: cardColor,
    borderColor: "rgba(16, 16, 16, 0.22)",
    color: getContrastTextColor(cardColor),
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(editable ? attributes : {})}
      {...(editable ? listeners : {})}
      className={`flex min-h-[64px] w-full flex-col justify-between gap-1 rounded-lg border px-3 py-2 text-[#101010] ${
        editable ? "cursor-grab active:cursor-grabbing" : ""
      } ${isDragging ? "z-40 opacity-85 shadow-lg" : ""}`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="min-w-0 flex-1 truncate text-[12px] font-semibold leading-tight">
          {mode === "grupo"
            ? cell.asignatura_nombre
            : mode === "docente"
              ? `${cell.grupo_id} · ${cell.asignatura_nombre}`
              : cell.grupo_id}
        </span>
        {isPinned && (
          <Pin
            className="schedule-pin-icon h-3 w-3 shrink-0"
            style={{
              filter:
                getContrastTextColor(cardColor) === "#101010"
                  ? "brightness(0) saturate(100%)"
                  : "brightness(0) invert(0.92)",
            }}
          />
        )}
        {cell.es_tutoria && (
          <span
            className="schedule-cell-tag max-w-[42%] shrink-0 truncate rounded px-1.5 py-0.5 text-[10px] font-semibold"
            title="Tutoría grupal"
          >
            Tutoría grupal
          </span>
        )}
        {cell.grupo_acoplado_id && (
          <span
            className="schedule-cell-tag max-w-[42%] shrink-0 truncate rounded px-1.5 py-0.5 text-[10px] font-semibold"
            title={`Acoplada a ${cell.grupo_acoplado_id}`}
          >
            Acoplada a {cell.grupo_acoplado_id}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 text-[11px] leading-tight opacity-90">
        {mode === "docente" ? (
          <span className="truncate">{cell.asignatura_nombre}</span>
        ) : (
          <>
            <span
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[9px] font-bold"
              style={{
                backgroundColor: "#3a3a3a",
                borderColor: cell.docente_color,
                color: "#f1f1f1",
              }}
            >
              {getInitials(cell.docente_nombre)}
            </span>
            <span className="truncate">{cell.docente_nombre}</span>
          </>
        )}
      </div>
    </div>
  );
}
