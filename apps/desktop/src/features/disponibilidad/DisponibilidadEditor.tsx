import { useEffect, useState } from "react";
import { CheckCircle2, RotateCcw, Save } from "../../components/icons";
import { DisponibilidadGrid } from "../../components/DisponibilidadGrid";
import { Button } from "../../components/ui/Button";
import { BulkDeleteButton } from "../../components/ui/BulkDeleteButton";
import { Modal } from "../../components/ui/Modal";
import {
  getDisponibilidad,
  getMascaraEncuentro,
  saveDisponibilidad,
  bulkDelete,
  bulkDeleteCount,
} from "../../lib/tauri";
import type {
  DisponibilidadEntidadTipo,
  DisponibilidadSlot,
} from "../../lib/types";

interface DisponibilidadEditorProps {
  entidadTipo: DisponibilidadEntidadTipo;
  entidadId: string;
  entidadNombre: string;
  onSaved?: (slotsDisponibles: number) => void;
}

function buildEmptySlots(defaultVal: boolean): DisponibilidadSlot[] {
  const out: DisponibilidadSlot[] = [];
  for (let dia = 1; dia <= 5; dia += 1) {
    for (let hora = 1; hora <= 8; hora += 1) {
      out.push({ dia, hora, disponible: defaultVal });
    }
  }
  return out;
}

export function DisponibilidadEditor({
  entidadTipo,
  entidadId,
  entidadNombre,
  onSaved,
}: DisponibilidadEditorProps) {
  const [slots, setSlots] = useState<DisponibilidadSlot[]>(() =>
    buildEmptySlots(entidadTipo !== "docente"),
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [totalDisponibilidades, setTotalDisponibilidades] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setSavedNotice(false);
    getDisponibilidad(entidadTipo, entidadId)
      .then((data) => {
        if (!active) return;
        setSlots(data);
        setDirty(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(String(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    bulkDeleteCount("disponibilidad").then(setTotalDisponibilidades).catch((err) => {
      if (active) setError(String(err));
    });
    return () => {
      active = false;
    };
  }, [entidadTipo, entidadId]);

  const countAvailable = slots.filter((s) => s.disponible).length;

  function toggleSlot(dia: number, hora: number) {
    setSlots((prev) =>
      prev.map((s) =>
        s.dia === dia && s.hora === hora
          ? { ...s, disponible: !s.disponible }
          : s,
      ),
    );
    setDirty(true);
    setSavedNotice(false);
  }

  function toggleDia(dia: number) {
    setSlots((prev) => {
      const daySlots = prev.filter((s) => s.dia === dia);
      const allOn = daySlots.every((s) => s.disponible);
      return prev.map((s) =>
        s.dia === dia ? { ...s, disponible: !allOn } : s,
      );
    });
    setDirty(true);
    setSavedNotice(false);
  }

  function toggleHora(hora: number) {
    setSlots((prev) => {
      const hourSlots = prev.filter((s) => s.hora === hora);
      const allOn = hourSlots.every((s) => s.disponible);
      return prev.map((s) =>
        s.hora === hora ? { ...s, disponible: !allOn } : s,
      );
    });
    setDirty(true);
    setSavedNotice(false);
  }

  function setAll(value: boolean) {
    setSlots((prev) => prev.map((s) => ({ ...s, disponible: value })));
    setDirty(true);
    setSavedNotice(false);
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const updated = await saveDisponibilidad(entidadTipo, entidadId, slots);
      setSlots(updated);
      setDirty(false);
      setSavedNotice(true);
      onSaved?.(updated.filter((s) => s.disponible).length);
      setTotalDisponibilidades(await bulkDeleteCount("disponibilidad"));
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  }

  const tipoEtiqueta =
    entidadTipo === "docente"
      ? "Docente"
      : entidadTipo === "asignatura"
        ? "Asignatura"
        : "Grupo";

  return (
    <div data-guide="availability" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-[var(--text-main)]">
            Disponibilidad 5×8 — {tipoEtiqueta}: {entidadNombre}
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Máscara F<sub>e</sub> = disponibilidad del docente ∩ materia ∩ grupo ·{" "}
            <strong className="text-[var(--text-main)]">
              {countAvailable}/40
            </strong>{" "}
            slots habilitados
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <BulkDeleteButton
            label="Restablecer toda la disponibilidad"
            itemLabel="slots de disponibilidad"
            itemLabelSingular="slot de disponibilidad"
            count={totalDisponibilidades}
            disabled={loading || saving}
            onConfirm={async () => {
              await bulkDelete("disponibilidad");
              const refreshed = await getDisponibilidad(entidadTipo, entidadId);
              setSlots(refreshed);
              setDirty(false);
              setSavedNotice(false);
              setTotalDisponibilidades(await bulkDeleteCount("disponibilidad"));
            }}
          />
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setAll(true)}
            disabled={loading || saving}
          >
            Marcar todo
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setAll(false)}
            disabled={loading || saving}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Limpiar
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={handleSave}
            disabled={loading || saving || !dirty}
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Guardando..." : "Guardar disponibilidad"}
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {savedNotice && !dirty && (
        <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Disponibilidad guardada correctamente.
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] p-6 text-center text-xs text-[var(--text-muted)]">
          Cargando cuadrícula 5×8...
        </div>
      ) : (
        <DisponibilidadGrid
          slots={slots}
          onToggleSlot={toggleSlot}
          onToggleDia={toggleDia}
          onToggleHora={toggleHora}
        />
      )}

      <p className="text-[11px] text-[var(--text-muted)]">
        Consejo: haz clic en una celda para activarla o desactivarla, o en el
        encabezado de un día/hora para alternar toda la columna o fila.
      </p>
    </div>
  );
}

interface MascaraEncuentroModalProps {
  open: boolean;
  encuentroId: string | null;
  titulo: string;
  onClose: () => void;
}

export function MascaraEncuentroModal({
  open,
  encuentroId,
  titulo,
  onClose,
}: MascaraEncuentroModalProps) {
  const [slots, setSlots] = useState<DisponibilidadSlot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !encuentroId) return;
    let active = true;
    setLoading(true);
    setError(null);
    getMascaraEncuentro(encuentroId)
      .then((data) => {
        if (active) setSlots(data);
      })
      .catch((err) => {
        if (active) setError(String(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, encuentroId]);

  const allowedCount = slots.filter((s) => s.disponible).length;

  return (
    <Modal
      open={open}
      title="Máscara resultante F_e del encuentro"
      subtitle={`${titulo} · ${allowedCount}/40 slots permitidos (Docente ∩ Asignatura ∩ Grupo)`}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      {error && (
        <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}
      {loading ? (
        <div className="p-6 text-center text-xs text-[var(--text-muted)]">
          Calculando intersección F_e...
        </div>
      ) : (
        <DisponibilidadGrid slots={slots} readOnly />
      )}
    </Modal>
  );
}
