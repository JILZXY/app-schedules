import { useDraggable } from "@dnd-kit/core";
import { GripVertical, Layers } from "lucide-react";
import { getContrastTextColor } from "../../lib/colors";
import type { CeldaVersion, Encuentro } from "../../lib/types";

interface PaletteProps {
  grupoId: string;
  encuentrosGrupo: Encuentro[];
  celdasGrupo: CeldaVersion[];
  editable: boolean;
  selectedEncuentroId: string | null;
  onSelectEncuentro: (encuentroId: string | null) => void;
}

export function Palette({
  grupoId,
  encuentrosGrupo,
  celdasGrupo,
  editable,
  selectedEncuentroId,
  onSelectEncuentro,
}: PaletteProps) {
  const placedCountByEnc = new Map<string, number>();
  for (const c of celdasGrupo) {
    placedCountByEnc.set(
      c.encuentro_id,
      (placedCountByEnc.get(c.encuentro_id) ?? 0) + 1,
    );
  }

  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-main)]">
          <Layers className="h-4 w-4 text-[var(--navy-primary)]" />
          Paleta de asignaturas · {grupoId || "Sin grupo"}
        </div>
        <span className="text-[11px] text-[var(--text-muted)]">
          {editable
            ? "Arrastra una ficha a la cuadrícula o haz clic en ella y luego en la celda destino."
            : "Solo lectura: crea o restaura un borrador para colocar fichas."}
        </span>
      </div>

      {encuentrosGrupo.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-soft)] bg-[#faf9f6] p-3 text-center text-xs text-[var(--text-muted)]">
          Este grupo no tiene encuentros registrados.
        </div>
      ) : (
        <div className="motion-stagger-list flex flex-wrap gap-2">
          {encuentrosGrupo.map((enc) => {
            const placed = placedCountByEnc.get(enc.id) ?? 0;
            const remaining = Math.max(0, enc.horas_semanales - placed);
            return (
              <PaletteChip
                key={enc.id}
                encuentro={enc}
                placed={placed}
                remaining={remaining}
                editable={editable && remaining > 0 && enc.periodo_valido}
                selected={selectedEncuentroId === enc.id}
                onSelect={() =>
                  onSelectEncuentro(
                    selectedEncuentroId === enc.id ? null : enc.id,
                  )
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function PaletteChip({
  encuentro,
  placed,
  remaining,
  editable,
  selected,
  onSelect,
}: {
  encuentro: Encuentro;
  placed: number;
  remaining: number;
  editable: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: `palette:${encuentro.id}`,
      disabled: !editable,
      data: {
        kind: "palette",
        encuentroId: encuentro.id,
      },
    });

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
        backgroundColor: encuentro.asignatura_color,
        color: getContrastTextColor(encuentro.asignatura_color),
      }
    : {
        backgroundColor: encuentro.asignatura_color,
        color: getContrastTextColor(encuentro.asignatura_color),
      };

  return (
    <button
      ref={setNodeRef}
      type="button"
      onClick={editable ? onSelect : undefined}
      disabled={!editable}
      style={style}
      {...(editable ? attributes : {})}
      {...(editable ? listeners : {})}
      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-all ${
        editable ? "cursor-grab active:cursor-grabbing" : "cursor-default opacity-55"
      } ${
        selected
          ? "border-[var(--navy-primary)] ring-2 ring-[var(--navy-primary)]/40"
          : "border-black/15"
      } ${isDragging ? "z-40 opacity-85 shadow-lg" : "shadow-2xs"}`}
      title={
        remaining === 0
          ? `${encuentro.asignatura_nombre}: todas las horas colocadas`
          : `${encuentro.asignatura_nombre} (${encuentro.docente_nombre}) · ${remaining} h por colocar`
      }
    >
      {editable && <GripVertical className="h-3.5 w-3.5 shrink-0 opacity-60" />}
      <div className="min-w-0">
        <div className="truncate font-semibold">
          {encuentro.asignatura_nombre}
        </div>
        <div className="truncate text-[10px] opacity-80">
          {encuentro.docente_nombre} · {placed}/{encuentro.horas_semanales} h
          {remaining > 0 ? ` (faltan ${remaining})` : ""}
        </div>
      </div>
    </button>
  );
}
