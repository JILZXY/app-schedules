import { useState } from "react";
import { ArrowRightLeft, Ban, Pin, PinOff } from "../../components/icons";
import { Button } from "../../components/ui/Button";
import { ConfirmDeleteButton } from "../../components/ui/ConfirmDeleteButton";
import { getContrastTextColor } from "../../lib/colors";
import { DIAS, HORAS, getInitials } from "../../lib/format";
import type { BloqueoCelda, CeldaVersion, Encuentro } from "../../lib/types";

interface DetailPanelProps {
  editable: boolean;
  grupoId: string;
  selectedSlot: { dia: number; hora: number } | null;
  selectedCell: CeldaVersion | null;
  encuentrosGrupo: Encuentro[];
  celdasAll: CeldaVersion[];
  bloqueos: BloqueoCelda[];
  movingOrigin: {
    encuentroId: string;
    dia: number;
    hora: number;
  } | null;
  onStartMoveByClick: (celda: CeldaVersion) => void;
  onCancelMoveByClick: () => void;
  onQuitar: (celda: CeldaVersion) => Promise<void>;
  onTogglePin: (celda: CeldaVersion, pinned: boolean) => Promise<void>;
  onToggleProhibido: (
    encuentroId: string,
    dia: number,
    hora: number,
    currentlyProhibited: boolean,
  ) => Promise<void>;
}

export function DetailPanel({
  editable,
  grupoId,
  selectedSlot,
  selectedCell,
  encuentrosGrupo,
  celdasAll,
  bloqueos,
  movingOrigin,
  onStartMoveByClick,
  onCancelMoveByClick,
  onQuitar,
  onTogglePin,
  onToggleProhibido,
}: DetailPanelProps) {
  const [prohEncuentroId, setProhEncuentroId] = useState<string>("");

  if (!selectedSlot) {
    return (
      <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 text-xs text-[var(--text-muted)] shadow-xs">
        <div className="font-semibold text-[var(--text-main)]">
          Panel de detalle
        </div>
        <p className="mt-1.5">
          Haz clic en cualquier celda de la cuadrícula para ver su asignatura,
          docente, horas y opciones para fijar (pin), mover, quitar o bloquear el
          slot.
        </p>
      </div>
    );
  }

  const diaNombre =
    DIAS.find((d) => d.dia === selectedSlot.dia)?.nombre ??
    `Día ${selectedSlot.dia}`;
  const horaRango =
    HORAS.find((h) => h.hora === selectedSlot.hora)?.rango ??
    `H${selectedSlot.hora}`;

  if (selectedCell) {
    const enc = encuentrosGrupo.find(
      (e) => e.id === selectedCell.encuentro_id,
    );
    const colocadas = celdasAll.filter(
      (c) => c.encuentro_id === selectedCell.encuentro_id,
    ).length;
    const isPinned = bloqueos.some(
      (b) =>
        b.encuentro_id === selectedCell.encuentro_id &&
        b.dia === selectedCell.dia &&
        b.hora === selectedCell.hora &&
        b.tipo === "pin",
    );
    const isMovingThis =
      movingOrigin?.encuentroId === selectedCell.encuentro_id &&
      movingOrigin.dia === selectedCell.dia &&
      movingOrigin.hora === selectedCell.hora;

    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 text-xs shadow-xs">
        <div className="flex items-start justify-between gap-2 border-b border-[var(--border-soft)] pb-2.5">
          <div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">
              {diaNombre} · {horaRango}
            </div>
            <h3 className="mt-0.5 text-sm font-semibold text-[var(--text-main)]">
              {selectedCell.asignatura_nombre}
            </h3>
          </div>
          <span
            className="h-6 w-6 shrink-0 rounded-lg border border-black/10"
            style={{ backgroundColor: selectedCell.asignatura_color }}
          />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Grupo</span>
            <span className="font-semibold text-[var(--text-main)]">
              {selectedCell.grupo_id}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-muted)]">Docente</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-main)]">
              <span
                className="flex h-5 w-5 items-center justify-center rounded-full border border-black/10 text-[9px] font-bold"
                style={{
                  backgroundColor: selectedCell.docente_color,
                  color: getContrastTextColor(selectedCell.docente_color),
                }}
              >
                {getInitials(selectedCell.docente_nombre)}
              </span>
              {selectedCell.docente_nombre}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Horas colocadas</span>
            <span className="font-semibold text-[var(--text-main)]">
              {colocadas} / {enc?.horas_semanales ?? colocadas} h
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Estado del slot</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                isPinned
                  ? "bg-[var(--bg-app)] text-[var(--text-main)]"
                  : "bg-[#faf9f6] text-[var(--text-muted)]"
              }`}
            >
              {isPinned ? "Fijada (pin x[e,t]=1)" : "Libre"}
            </span>
          </div>
        </div>

        {editable && (
          <div className="mt-1 flex flex-col gap-1.5 border-t border-[var(--border-soft)] pt-3">
            <Button
              size="sm"
              variant={isPinned ? "primary" : "secondary"}
              onClick={() => void onTogglePin(selectedCell, isPinned)}
            >
              {isPinned ? (
                <>
                  <PinOff className="h-3.5 w-3.5" />
                  Quitar pin
                </>
              ) : (
                <>
                  <Pin className="h-3.5 w-3.5" />
                  Fijar celda (pin)
                </>
              )}
            </Button>

            {isMovingThis ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={onCancelMoveByClick}
              >
                Cancelar mover (elige celda destino)
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                disabled={isPinned}
                title={
                  isPinned
                    ? "Quita el pin antes de mover la celda"
                    : "Haz clic aquí y luego en otra celda para mover"
                }
                onClick={() => onStartMoveByClick(selectedCell)}
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                Mover a otra celda
              </Button>
            )}

            <ConfirmDeleteButton
              targetLabel={`la clase “${enc?.asignatura_nombre ?? "seleccionada"}” del horario`}
              buttonLabel="Quitar de este slot"
              showButtonLabel
              dialogTitle="Quitar clase del horario"
              modalSubtitle="El encuentro seguirá disponible para volver a asignarlo."
              confirmationMessage={`Se quitará “${enc?.asignatura_nombre ?? "la clase seleccionada"}” de ${diaNombre}, ${horaRango}.`}
              confirmLabel="Quitar"
              processingLabel="Quitando..."
              onConfirm={() => onQuitar(selectedCell)}
            />
          </div>
        )}
      </div>
    );
  }

  const targetEncId =
    encuentrosGrupo.some((e) => e.id === prohEncuentroId)
      ? prohEncuentroId
      : (encuentrosGrupo[0]?.id ?? "");

  const isProhibited = targetEncId
    ? bloqueos.some(
        (b) =>
          b.encuentro_id === targetEncId &&
          b.dia === selectedSlot.dia &&
          b.hora === selectedSlot.hora &&
          b.tipo === "prohibido",
      )
    : false;

  const activeProhibidosSlot = bloqueos.filter(
    (b) =>
      b.dia === selectedSlot.dia &&
      b.hora === selectedSlot.hora &&
      b.tipo === "prohibido" &&
      encuentrosGrupo.some((e) => e.id === b.encuentro_id),
  );

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 text-xs shadow-xs">
      <div className="border-b border-[var(--border-soft)] pb-2.5">
        <div className="text-[11px] font-medium text-[var(--text-muted)]">
          {diaNombre} · {horaRango}
        </div>
        <h3 className="mt-0.5 text-sm font-semibold text-[var(--text-main)]">
          Slot vacío · {grupoId}
        </h3>
      </div>

      {editable && encuentrosGrupo.length > 0 ? (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-medium text-[var(--text-main)]">
              Bloquear / desbloquear slot (x[e,t]=0)
            </span>
            <select
              value={targetEncId}
              onChange={(e) => setProhEncuentroId(e.target.value)}
              className="rounded-xl border border-[var(--border-soft)] bg-white px-2.5 py-1.5 text-xs"
            >
              {encuentrosGrupo.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.asignatura_nombre}
                </option>
              ))}
            </select>
          </label>

          <Button
            size="sm"
            variant={isProhibited ? "primary" : "secondary"}
            disabled={!targetEncId}
            onClick={() =>
              void onToggleProhibido(
                targetEncId,
                selectedSlot.dia,
                selectedSlot.hora,
                isProhibited,
              )
            }
          >
            <Ban className="h-3.5 w-3.5" />
            {isProhibited ? "Desbloquear slot" : "Bloquear slot (x=0)"}
          </Button>
        </div>
      ) : (
        <p className="text-[var(--text-muted)]">
          Slot libre en la vista actual.
        </p>
      )}

      {activeProhibidosSlot.length > 0 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-800">
          <div className="font-semibold">Bloqueados en este slot:</div>
          <ul className="mt-1 list-disc pl-4">
            {activeProhibidosSlot.map((b) => {
              const enc = encuentrosGrupo.find((e) => e.id === b.encuentro_id);
              return <li key={b.id}>{enc?.asignatura_nombre ?? b.encuentro_id}</li>;
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
