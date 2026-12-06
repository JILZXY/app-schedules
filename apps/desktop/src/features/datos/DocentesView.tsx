import { isTauriRuntime } from "../../lib/tauri";
import { useCreateAction } from "../../app/useCreateAction";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Pencil, Plus } from "../../components/icons";
import { ColorPicker } from "../../components/ColorPicker";
import { Button } from "../../components/ui/Button";
import { BulkDeleteButton } from "../../components/ui/BulkDeleteButton";
import { ConfirmDeleteButton } from "../../components/ui/ConfirmDeleteButton";
import { Modal } from "../../components/ui/Modal";
import { getContrastTextColor, getNextFreeColor } from "../../lib/colors";
import { getInitials } from "../../lib/format";
import {
  createDocente,
  deleteDocente,
  bulkDelete,
  listDocentes,
  updateDocente,
} from "../../lib/tauri";
import type {
  ContratoDocente,
  DisponibilidadEntidadTipo,
  Docente,
} from "../../lib/types";

interface DocentesViewProps {
  renderDisponibilidad: (props: {
    entidadTipo: DisponibilidadEntidadTipo;
    entidadId: string;
    entidadNombre: string;
    onSaved?: () => void;
  }) => ReactNode;
}

export function DocentesView({ renderDisponibilidad }: DocentesViewProps) {
  const [docentes, setDocentes] = useState<Docente[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Docente | null>(null);
  const [nombre, setNombre] = useState("");
  const [contrato, setContrato] = useState<ContratoDocente>("PA");
  const [correo, setCorreo] = useState("");
  const [color, setColor] = useState("");
  const [comentarios, setComentarios] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listDocentes();
      setDocentes(list);
      setSelectedId((prev) => {
        if (prev && list.some((d) => d.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selected = docentes.find((d) => d.id === selectedId) ?? null;

  function openCreate() {
    setEditing(null);
    setNombre("");
    setContrato("PA");
    setCorreo("");
    setColor(getNextFreeColor(docentes.map((d) => d.color)));
    setComentarios("");
    setFormError(null);
    setModalOpen(true);
  }

  useCreateAction("docentes", !loading, openCreate);

  function openEdit(item: Docente) {
    setEditing(item);
    setNombre(item.nombre);
    setContrato(item.contrato);
    setCorreo(item.correo ?? "");
    setColor(item.color);
    setComentarios(item.comentarios ?? "");
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const nombreNormalizado = nombre.trim().replace(/\s+/g, " ");
    if (!nombreNormalizado) {
      setFormError("Escribe el nombre del docente.");
      return;
    }
    if (correo.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim())) {
      setFormError("Revisa el formato del correo.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const payload = {
        nombre: nombreNormalizado,
        contrato,
        correo: correo.trim() || null,
        color,
        comentarios: comentarios.trim() || null,
      };
      const saved = editing
        ? await updateDocente(editing.id, payload)
        : await createDocente(payload);
      await loadAll();
      setSelectedId(saved.id);
      setModalOpen(false);
    } catch (err) {
      setFormError(String(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(item: Docente) {
    await deleteDocente(item.id);
    await loadAll();
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-5 py-4 shadow-xs">
        <div>
          <h1 className="text-lg font-semibold text-[var(--text-main)]">
            Docentes
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Revisa carga y disponibilidad docente.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <BulkDeleteButton label="Eliminar todos los docentes" itemLabel="docentes" itemLabelSingular="docente" count={docentes.length} disabled={loading} onConfirm={async () => { await bulkDelete("docentes"); await loadAll(); }} />
          <Button data-guide="create-teacher" variant="primary" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" />
            Nuevo docente
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="flex flex-col gap-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 shadow-xs lg:col-span-4">
          {loading ? (
            <div className="p-4 text-center text-xs text-[var(--text-muted)]">
              Cargando docentes...
            </div>
          ) : docentes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-soft)] bg-[#faf9f6] p-6 text-center text-xs text-[var(--text-muted)]">
              No hay docentes registrados todavía.
            </div>
          ) : (
            <ul data-guide="catalog-list" className="motion-stagger-list flex flex-col gap-2">
              {docentes.map((d) => {
                const active = d.id === selected?.id;
                return (
                  <li
                    key={d.id}
                    className={`motion-card flex items-center justify-between gap-2 rounded-xl border p-3 transition-colors ${
                      active
                        ? "border-[var(--navy-primary)] bg-[#f4f7fb]"
                        : "border-[var(--border-soft)] bg-white hover:bg-[#faf9f6]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(d.id)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                    >
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-black/10 text-sm font-bold"
                        style={{
                          backgroundColor: d.color,
                          color: getContrastTextColor(d.color),
                        }}
                      >
                        {getInitials(d.nombre)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[var(--text-main)]">
                          {d.nombre}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {d.contrato} · {d.carga_asignada} h asignadas ·{" "}
                          <span
                            className={
                              d.slots_disponibles < d.carga_asignada
                                ? "font-semibold text-rose-600"
                                : ""
                            }
                          >
                            {d.slots_disponibles}/40 slots
                          </span>
                        </div>
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openEdit(d)}
                        title="Editar docente"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <ConfirmDeleteButton
                        targetLabel={`el docente “${d.nombre}”`}
                        buttonLabel={`Eliminar docente ${d.nombre}`}
                        onConfirm={() => handleDelete(d)}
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
              Selecciona o registra un docente para editar su ficha y su
              disponibilidad 5×8.
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-soft)] pb-3">
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-black/10 text-sm font-bold"
                    style={{
                      backgroundColor: selected.color,
                      color: getContrastTextColor(selected.color),
                    }}
                  >
                    {getInitials(selected.nombre)}
                  </span>
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--text-main)]">
                      {selected.nombre}
                    </h2>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Contrato {selected.contrato} (informativo)
                      {selected.correo ? ` · ${selected.correo}` : ""}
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

              {selected.comentarios && (
                <div className="rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] px-3.5 py-2.5 text-xs">
                  <div className="text-[10px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                    Comentarios (solo informativo · no entra al solver)
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-[var(--text-main)]">
                    {selected.comentarios}
                  </p>
                </div>
              )}

              {renderDisponibilidad({
                entidadTipo: "docente",
                entidadId: selected.id,
                entidadNombre: selected.nombre,
                onSaved: () => void loadAll(),
              })}
            </div>
          )}
        </div>
      </div>

      <Modal
        open={modalOpen}
        title={editing ? "Editar docente" : "Nuevo docente"}
        subtitle="Asigna contrato, color y disponibilidad."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 text-xs">
          <label className="flex flex-col gap-1">
            <span className="font-medium text-[var(--text-main)]">
              Nombre completo *
            </span>
            <input
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. María del Carmen Mijangos Córdova"
              className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-medium text-[var(--text-main)]">
                Contrato (informativo)
              </span>
              <select
                value={contrato}
                onChange={(e) =>
                  setContrato(e.target.value as ContratoDocente)
                }
                className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs"
              >
                <option value="PA">PA — Profesor de Asignatura</option>
                <option value="PTC">PTC — Tiempo Completo</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-medium text-[var(--text-main)]">
                Correo (opcional)
              </span>
              <input
                type="email"
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                placeholder="docente@universidad.edu"
                className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs"
              />
            </label>
          </div>

          <ColorPicker value={color} onChange={setColor} />

          <label className="flex flex-col gap-1">
            <span className="font-medium text-[var(--text-main)]">
              Comentarios (solo informativo · no entra al solver)
            </span>
            <textarea
              rows={3}
              value={comentarios}
              onChange={(e) => setComentarios(e.target.value)}
              placeholder="Notas del docente. Si un comentario restringe horario, refléjalo en su cuadrícula 5×8."
              className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs"
            />
          </label>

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
              {submitting ? "Guardando..." : "Guardar docente"}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
