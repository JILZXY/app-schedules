import { isTauriRuntime } from "../../lib/tauri";
import { useCreateAction } from "../../app/useCreateAction";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Pencil, Plus } from "../../components/icons";
import { ColorPicker } from "../../components/ColorPicker";
import { Button } from "../../components/ui/Button";
import { BulkDeleteButton } from "../../components/ui/BulkDeleteButton";
import { ConfirmDeleteButton } from "../../components/ui/ConfirmDeleteButton";
import { Modal } from "../../components/ui/Modal";
import { getNextFreeColor } from "../../lib/colors";
import { formatPeriodo, PERIODOS_SUGERIDOS } from "../../lib/format";
import {
  createAsignatura,
  deleteAsignatura,
  bulkDelete,
  bulkDeleteCount,
  listAsignaturas,
  updateAsignatura,
} from "../../lib/tauri";
import type { Asignatura, DisponibilidadEntidadTipo } from "../../lib/types";

interface AsignaturasViewProps {
  renderDisponibilidad: (props: {
    entidadTipo: DisponibilidadEntidadTipo;
    entidadId: string;
    entidadNombre: string;
    onSaved?: () => void;
  }) => ReactNode;
}

export function AsignaturasView({ renderDisponibilidad }: AsignaturasViewProps) {
  const [asignaturas, setAsignaturas] = useState<Asignatura[]>([]);
  const [allPeriodos, setAllPeriodos] = useState<number[]>([]);
  const [totalAsignaturas, setTotalAsignaturas] = useState(0);
  const [periodoFilter, setPeriodoFilter] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Asignatura | null>(null);
  const [nombre, setNombre] = useState("");
  const [color, setColor] = useState("");
  const [periodos, setPeriodos] = useState<number[]>([1]);
  const [customPeriodo, setCustomPeriodo] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [all, filtered, total] = await Promise.all([
        listAsignaturas(),
        listAsignaturas(periodoFilter),
        bulkDeleteCount("asignaturas"),
      ]);
      setTotalAsignaturas(total);
      const pSet = new Set<number>();
      for (const a of all) {
        for (const p of a.periodos) pSet.add(p);
      }
      setAllPeriodos(Array.from(pSet).sort((x, y) => x - y));
      setAsignaturas(filtered);
      setSelectedId((prev) => {
        if (prev && filtered.some((a) => a.id === prev)) return prev;
        return filtered[0]?.id ?? null;
      });
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [periodoFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selected = asignaturas.find((a) => a.id === selectedId) ?? null;

  function openCreate() {
    setEditing(null);
    setNombre("");
    setColor(getNextFreeColor(asignaturas.map((a) => a.color)));
    setPeriodos(periodoFilter ? [periodoFilter] : [1]);
    setCustomPeriodo("");
    setFormError(null);
    setModalOpen(true);
  }

  useCreateAction("asignaturas", !loading, openCreate);

  function openEdit(item: Asignatura) {
    setEditing(item);
    setNombre(item.nombre);
    setColor(item.color);
    setPeriodos([...item.periodos]);
    setCustomPeriodo("");
    setFormError(null);
    setModalOpen(true);
  }

  function togglePeriodoPill(p: number) {
    setPeriodos((prev) =>
      prev.includes(p)
        ? prev.filter((x) => x !== p)
        : [...prev, p].sort((x, y) => x - y),
    );
  }

  function addCustomPeriodo() {
    const rawPeriodo = customPeriodo.trim();
    if (!rawPeriodo) return;
    const parsed = Number(rawPeriodo);
    if (
      !/^\d+$/.test(rawPeriodo) ||
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      parsed > 99
    ) {
      setFormError("Usa un periodo entero entre 1 y 99.");
      return;
    }
    setFormError(null);
    setPeriodos((prev) =>
      prev.includes(parsed) ? prev : [...prev, parsed].sort((x, y) => x - y),
    );
    setCustomPeriodo("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const nombreNormalizado = nombre.trim().replace(/\s+/g, " ");
    if (!nombreNormalizado) {
      setFormError("Escribe el nombre de la asignatura.");
      return;
    }
    if (periodos.length === 0) {
      setFormError("Selecciona al menos un periodo.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const payload = {
        nombre: nombreNormalizado,
        color,
        periodos,
      };
      const saved = editing
        ? await updateAsignatura(editing.id, payload)
        : await createAsignatura(payload);
      await loadAll();
      setSelectedId(saved.id);
      setModalOpen(false);
    } catch (err) {
      setFormError(String(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(item: Asignatura) {
    await deleteAsignatura(item.id);
    await loadAll();
  }

  const pillsPool = Array.from(
    new Set([...PERIODOS_SUGERIDOS, ...periodos]),
  ).sort((a, b) => a - b);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-5 py-4 shadow-xs">
        <div>
          <h1 className="text-lg font-semibold text-[var(--text-main)]">
            Asignaturas
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Asigna colores y disponibilidad por periodo.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <BulkDeleteButton label="Eliminar todas las asignaturas" itemLabel="asignaturas" itemLabelSingular="asignatura" count={totalAsignaturas} disabled={loading} onConfirm={async () => { await bulkDelete("asignaturas"); await loadAll(); }} />
          <Button data-guide="create-subject" variant="primary" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" />
            Nueva asignatura
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 shadow-xs lg:col-span-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">
              Periodo:
            </span>
            <button
              type="button"
              onClick={() => setPeriodoFilter(null)}
              className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                periodoFilter === null
                  ? "bg-[var(--navy-primary)] text-white"
                  : "bg-[#faf9f6] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              }`}
            >
              Todos
            </button>
            {allPeriodos.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriodoFilter(p)}
                className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  periodoFilter === p
                    ? "bg-[var(--navy-primary)] text-white"
                    : "bg-[#faf9f6] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                }`}
              >
                {formatPeriodo(p)}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="p-4 text-center text-xs text-[var(--text-muted)]">
              Cargando asignaturas...
            </div>
          ) : asignaturas.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-soft)] bg-[#faf9f6] p-6 text-center text-xs text-[var(--text-muted)]">
              No hay asignaturas registradas
              {periodoFilter !== null
                ? ` en el periodo ${formatPeriodo(periodoFilter)}`
                : ""}
              .
            </div>
          ) : (
            <ul data-guide="catalog-list" className="motion-stagger-list flex flex-col gap-2">
              {asignaturas.map((a) => {
                const active = a.id === selected?.id;
                return (
                  <li
                    key={a.id}
                    className={`motion-card flex items-center justify-between gap-2 rounded-xl border p-3 transition-colors ${
                      active
                        ? "border-[var(--navy-primary)] bg-[#f4f7fb]"
                        : "border-[var(--border-soft)] bg-white hover:bg-[#faf9f6]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(a.id)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                    >
                      <span
                        className="h-9 w-9 shrink-0 rounded-xl border border-black/10"
                        style={{ backgroundColor: a.color }}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[var(--text-main)]">
                          {a.nombre}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {a.periodos.map((p) => (
                            <span
                              key={p}
                              className="rounded-full bg-[var(--bg-app)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]"
                            >
                              P{formatPeriodo(p)}
                            </span>
                          ))}
                        </div>
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openEdit(a)}
                        title="Editar asignatura"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <ConfirmDeleteButton
                        targetLabel={`la asignatura “${a.nombre}”`}
                        buttonLabel={`Eliminar asignatura ${a.nombre}`}
                        onConfirm={() => handleDelete(a)}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-xs lg:col-span-8">
          {!selected ? (
            <div className="flex h-full min-h-48 items-center justify-center text-xs text-[var(--text-muted)]">
              Selecciona o registra una asignatura para editar su disponibilidad
              5×8.
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-soft)] pb-3">
                <div className="flex items-center gap-3">
                  <span
                    className="h-10 w-10 rounded-xl border border-black/10"
                    style={{ backgroundColor: selected.color }}
                  />
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--text-main)]">
                      {selected.nombre}
                    </h2>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Periodos:{" "}
                      {selected.periodos.map((p) => formatPeriodo(p)).join(", ")}
                    </div>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => openEdit(selected)}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar ficha
                </Button>
              </div>

              {renderDisponibilidad({
                entidadTipo: "asignatura",
                entidadId: selected.id,
                entidadNombre: selected.nombre,
              })}
            </div>
          )}
        </div>
      </div>

      <Modal
        open={modalOpen}
        title={editing ? "Editar asignatura" : "Nueva asignatura"}
        subtitle="Elige periodos y color."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 text-xs">
          <label className="flex flex-col gap-1">
            <span className="font-medium text-[var(--text-main)]">
              Nombre de la asignatura *
            </span>
            <input
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. Fundamentos Matemáticos"
              className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs"
            />
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="font-medium text-[var(--text-main)]">
              Periodos en los que se imparte *
            </span>
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] p-2.5">
              {pillsPool.map((p) => {
                const selectedPill = periodos.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => togglePeriodoPill(p)}
                    aria-pressed={selectedPill}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      selectedPill
                        ? "border-[var(--navy-primary)] bg-[var(--navy-primary)] text-white"
                        : "border-[var(--border-soft)] bg-white text-[var(--text-muted)] hover:text-[var(--text-main)]"
                    }`}
                  >
                    {formatPeriodo(p)}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={99}
                value={customPeriodo}
                onChange={(e) => setCustomPeriodo(e.target.value)}
                placeholder="Otro periodo (ej. 11)"
                className="w-40 rounded-xl border border-[var(--border-soft)] bg-white px-3 py-1.5 text-xs"
              />
              <Button
                size="sm"
                variant="secondary"
                onClick={addCustomPeriodo}
                disabled={!customPeriodo.trim()}
              >
                Agregar pastilla
              </Button>
            </div>
          </div>

          <ColorPicker value={color} onChange={setColor} />

          {formError && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {formError}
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
            <Button type="submit" variant="primary" disabled={!isTauriRuntime() || submitting}>
              {submitting ? "Guardando..." : "Guardar asignatura"}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
