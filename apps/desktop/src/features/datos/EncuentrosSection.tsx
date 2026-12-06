import { isTauriRuntime } from "../../lib/tauri";
import { useState, type FormEvent } from "react";
import { AlertTriangle, Eye, Pencil, Plus } from "../../components/icons";
import { Button } from "../../components/ui/Button";
import { ConfirmDeleteButton } from "../../components/ui/ConfirmDeleteButton";
import { Modal } from "../../components/ui/Modal";
import { formatPeriodo, getInitials } from "../../lib/format";
import {
  createEncuentro,
  deleteEncuentro,
  updateEncuentro,
} from "../../lib/tauri";
import type { Asignatura, Docente, Encuentro, Grupo } from "../../lib/types";

interface EncuentrosSectionProps {
  grupoSeleccionado?: Grupo | null;
  grupos: Grupo[];
  asignaturas: Asignatura[];
  docentes: Docente[];
  encuentros: Encuentro[];
  onRefresh: () => Promise<void>;
  onInspectMascara: (encuentro: Encuentro) => void;
}

export function EncuentrosSection({
  grupoSeleccionado,
  grupos,
  asignaturas,
  docentes,
  encuentros,
  onRefresh,
  onInspectMascara,
}: EncuentrosSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Encuentro | null>(null);

  const [grupoId, setGrupoId] = useState("");
  const [asignaturaId, setAsignaturaId] = useState("");
  const [docenteId, setDocenteId] = useState("");
  const [horas, setHoras] = useState(4);
  const [esTutoria, setEsTutoria] = useState(false);
  const [grupoAcopladoId, setGrupoAcopladoId] = useState("");
  const [confirmPeriodoMismatch, setConfirmPeriodoMismatch] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleEncuentros = grupoSeleccionado
    ? encuentros.filter((e) => e.grupo_id === grupoSeleccionado.id)
    : encuentros;

  const totalHoras = visibleEncuentros.reduce(
    (sum, item) => sum + item.horas_semanales,
    0,
  );

  const selectedGrupo = grupos.find((g) => g.id === grupoId) ?? null;
  const selectedAsig = asignaturas.find((a) => a.id === asignaturaId) ?? null;
  const gruposAnfitriones = selectedGrupo
    ? grupos.filter(
        (g) => g.id !== selectedGrupo.id && g.periodo !== selectedGrupo.periodo,
      )
    : [];
  const periodoNumber = selectedGrupo
    ? Number.parseInt(selectedGrupo.periodo, 10)
    : Number.NaN;
  const periodoIncompatible =
    selectedGrupo !== null &&
    selectedAsig !== null &&
    !Number.isNaN(periodoNumber) &&
    !selectedAsig.periodos.includes(periodoNumber);

  function openCreate() {
    const defaultGrupo = grupoSeleccionado ?? grupos[0] ?? null;
    const defaultGrupoPer = defaultGrupo
      ? Number.parseInt(defaultGrupo.periodo, 10)
      : Number.NaN;
    const compatibleAsig =
      asignaturas.find((a) =>
        !Number.isNaN(defaultGrupoPer) ? a.periodos.includes(defaultGrupoPer) : true,
      ) ??
      asignaturas[0] ??
      null;

    setEditing(null);
    setGrupoId(defaultGrupo?.id ?? "");
    setAsignaturaId(compatibleAsig?.id ?? "");
    setDocenteId(docentes[0]?.id ?? "");
    setHoras(4);
    setEsTutoria(false);
    setGrupoAcopladoId("");
    setConfirmPeriodoMismatch(false);
    setError(null);
    setModalOpen(true);
  }

  function openEdit(item: Encuentro) {
    setEditing(item);
    setGrupoId(item.grupo_id);
    setAsignaturaId(item.asignatura_id);
    setDocenteId(item.docente_id);
    setHoras(item.horas_semanales);
    setEsTutoria(item.es_tutoria);
    setGrupoAcopladoId(item.grupo_acoplado_id ?? "");
    setConfirmPeriodoMismatch(!item.periodo_valido);
    setError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!grupoId || !asignaturaId || !docenteId) {
      setError("Selecciona grupo, asignatura y docente.");
      return;
    }
    if (periodoIncompatible && !confirmPeriodoMismatch) {
      setError(
        "No corresponde al periodo. Confirma el aviso explícitamente antes de guardar o elige una asignatura del mismo periodo.",
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        grupo_id: grupoId,
        asignatura_id: asignaturaId,
        docente_id: docenteId,
        horas_semanales: horas,
        es_tutoria: esTutoria,
        grupo_acoplado_id: grupoAcopladoId || null,
        forzar_periodo: periodoIncompatible ? confirmPeriodoMismatch : false,
      };
      if (editing) {
        await updateEncuentro(editing.id, payload);
      } else {
        await createEncuentro(payload);
      }
      await onRefresh();
      setModalOpen(false);
    } catch (err) {
      setError(String(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(item: Encuentro) {
    await deleteEncuentro(item.id);
    await onRefresh();
  }

  const faltanCatalogos =
    grupos.length === 0 || asignaturas.length === 0 || docentes.length === 0;

  return (
    <div data-guide="encounters" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-main)]">
            {grupoSeleccionado
              ? `Encuentros de ${grupoSeleccionado.id}`
              : "Todos los encuentros"}
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            {visibleEncuentros.length} asignatura(s) ·{" "}
            <strong className="text-[var(--text-main)]">
              {totalHoras}
              {grupoSeleccionado ? " / 40" : ""} h
            </strong>{" "}
            semanales
          </p>
        </div>

        <Button
          data-guide="create-encounter"
          variant="primary"
          size="sm"
          onClick={openCreate}
          disabled={faltanCatalogos}
          title={
            faltanCatalogos
              ? "Registra al menos 1 grupo, 1 asignatura y 1 docente primero"
              : "Agregar encuentro"
          }
        >
          <Plus className="h-3.5 w-3.5" />
          Agregar encuentro
        </Button>
      </div>

      {faltanCatalogos && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Para crear encuentros necesitas tener al menos un grupo, una asignatura
          y un docente registrados.
        </div>
      )}

      {error && !modalOpen && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {visibleEncuentros.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-soft)] bg-[#faf9f6] p-6 text-center text-xs text-[var(--text-muted)]">
          No hay encuentros registrados
          {grupoSeleccionado ? ` para ${grupoSeleccionado.id}` : ""}.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--border-soft)] bg-white">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-soft)] bg-[#faf9f6] text-[11px] font-semibold text-[var(--text-muted)] uppercase">
                {!grupoSeleccionado && <th className="px-3 py-2.5">Grupo</th>}
                <th className="px-3 py-2.5">Asignatura</th>
                <th className="px-3 py-2.5">Docente fijo</th>
                <th className="px-3 py-2.5 text-center">Horas</th>
                <th className="px-3 py-2.5 text-center">Slots F_e</th>
                <th className="px-3 py-2.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {visibleEncuentros.map((item) => (
                <tr
                  key={item.id}
                  className="border-b border-[var(--border-soft)] last:border-b-0 hover:bg-[#faf9f6]/60"
                >
                  {!grupoSeleccionado && (
                    <td className="px-3 py-2.5 font-semibold text-[var(--text-main)]">
                      {item.grupo_id}
                    </td>
                  )}
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="h-3 w-3 shrink-0 rounded-full border border-black/10"
                        style={{ backgroundColor: item.asignatura_color }}
                      />
                      <span className="font-medium text-[var(--text-main)]">
                        {item.asignatura_nombre}
                      </span>
                      {!item.periodo_valido && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                          <AlertTriangle className="h-3 w-3" />
                          No corresponde al periodo
                        </span>
                      )}
                      {item.es_tutoria && (
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                          Tutoría grupal
                        </span>
                      )}
                      {item.grupo_acoplado_id && (
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                          Acoplada a {item.grupo_acoplado_id}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-black/10 text-[10px] font-bold text-[var(--text-main)]"
                        style={{ backgroundColor: item.docente_color }}
                      >
                        {getInitials(item.docente_nombre)}
                      </span>
                      <span className="text-[var(--text-main)]">
                        {item.docente_nombre}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-center font-semibold text-[var(--text-main)]">
                    {item.horas_semanales} h
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        item.slots_factibles < item.horas_semanales
                          ? "bg-rose-100 text-rose-700"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {item.slots_factibles}/40
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onInspectMascara(item)}
                        title="Ver máscara F_e"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openEdit(item)}
                        title="Editar encuentro"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <ConfirmDeleteButton
                        targetLabel={`el encuentro “${item.asignatura_nombre} · ${item.grupo_id}”`}
                        buttonLabel={`Eliminar encuentro ${item.asignatura_nombre}`}
                        onConfirm={() => handleDelete(item)}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? "Editar encuentro" : "Nuevo encuentro"}
        subtitle="Asigna grupo, materia y docente."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="font-medium text-[var(--text-main)]">Grupo</span>
            <select
              required
              value={grupoId}
              onChange={(e) => {
                setGrupoId(e.target.value);
                setConfirmPeriodoMismatch(false);
              }}
              disabled={Boolean(grupoSeleccionado)}
              className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs text-[var(--text-main)] disabled:bg-[#faf9f6]"
            >
              {grupos.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.id} (Periodo {g.periodo})
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 rounded-xl border border-[var(--border-soft)] px-3 py-2 text-[var(--text-main)]">
            <input
              type="checkbox"
              checked={esTutoria}
              onChange={(e) => setEsTutoria(e.target.checked)}
              className="h-4 w-4 accent-violet-600"
            />
            <span className="font-medium">Es tutoría grupal</span>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-medium text-[var(--text-main)]">
              Acoplar a grupo (opcional)
            </span>
            <select
              value={grupoAcopladoId}
              onChange={(e) => setGrupoAcopladoId(e.target.value)}
              className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs text-[var(--text-main)]"
            >
              <option value="">Sin acoplamiento</option>
              {gruposAnfitriones.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.id} (Periodo {g.periodo})
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-medium text-[var(--text-main)]">
              Asignatura
            </span>
            <select
              required
              value={asignaturaId}
              onChange={(e) => {
                setAsignaturaId(e.target.value);
                setConfirmPeriodoMismatch(false);
              }}
              className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs text-[var(--text-main)]"
            >
              {asignaturas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre} (Periodos:{" "}
                  {a.periodos.map((p) => formatPeriodo(p)).join(", ")})
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-medium text-[var(--text-main)]">
              Docente *
            </span>
            <select
              required
              value={docenteId}
              onChange={(e) => setDocenteId(e.target.value)}
              className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs text-[var(--text-main)]"
            >
              {docentes.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nombre} ({d.contrato} · {d.slots_disponibles}/40 slots)
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-medium text-[var(--text-main)]">
              Horas semanales (1–8)
            </span>
            <input
              type="number"
              min={1}
              max={8}
              step={1}
              required
              value={horas}
              onChange={(e) =>
                setHoras(Math.max(1, Math.min(8, Number(e.target.value) || 1)))
              }
              className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs text-[var(--text-main)]"
            />
          </label>

          {periodoIncompatible && (
            <div className="flex flex-col gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-rose-800">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                No corresponde al periodo
              </div>
              <p className="text-[11px]">
                La asignatura{" "}
                <strong>{selectedAsig?.nombre}</strong> corresponde a periodo(s){" "}
                {selectedAsig?.periodos.map((p) => formatPeriodo(p)).join(", ")},
                pero el grupo <strong>{selectedGrupo?.id}</strong> es del
                periodo {selectedGrupo?.periodo}. El generador no la colocará
                como válida mientras no corresponda.
              </p>
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium">
                <input
                  type="checkbox"
                  checked={confirmPeriodoMismatch}
                  onChange={(e) => setConfirmPeriodoMismatch(e.target.checked)}
                />
                Entiendo el aviso y deseo guardarlo marcado como incompatible.
              </label>
            </div>
          )}

          {error && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="mt-1 flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setModalOpen(false)}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={
                !isTauriRuntime() || submitting || (periodoIncompatible && !confirmPeriodoMismatch)
              }
            >
              {submitting ? "Guardando..." : "Guardar encuentro"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
