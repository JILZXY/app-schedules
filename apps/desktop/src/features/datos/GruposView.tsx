import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { GrupoBadge } from "../../components/GrupoBadge";
import { Button } from "../../components/ui/Button";
import { BulkDeleteButton } from "../../components/ui/BulkDeleteButton";
import { Modal } from "../../components/ui/Modal";
import { formatPeriodo } from "../../lib/format";
import {
  createGrupo,
  deleteGrupo,
  bulkDelete,
  bulkDeleteCount,
  listAsignaturas,
  listDocentes,
  listEncuentros,
  listGrupos,
  updateGrupo,
} from "../../lib/tauri";
import type {
  Asignatura,
  DisponibilidadEntidadTipo,
  Docente,
  Encuentro,
  Grupo,
} from "../../lib/types";
import { EncuentrosSection } from "./EncuentrosSection";

interface GruposViewProps {
  renderDisponibilidad: (props: {
    entidadTipo: DisponibilidadEntidadTipo;
    entidadId: string;
    entidadNombre: string;
    onSaved?: () => void;
  }) => ReactNode;
  renderMascaraEncuentro: (props: {
    open: boolean;
    encuentroId: string | null;
    titulo: string;
    onClose: () => void;
  }) => ReactNode;
}

export function GruposView({
  renderDisponibilidad,
  renderMascaraEncuentro,
}: GruposViewProps) {
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [allGruposPeriodos, setAllGruposPeriodos] = useState<string[]>([]);
  const [totalGrupos, setTotalGrupos] = useState(0);
  const [asignaturas, setAsignaturas] = useState<Asignatura[]>([]);
  const [docentes, setDocentes] = useState<Docente[]>([]);
  const [encuentros, setEncuentros] = useState<Encuentro[]>([]);

  const [periodoFilter, setPeriodoFilter] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"encuentros" | "disponibilidad">(
    "encuentros",
  );
  const [pageTab, setPageTab] = useState<"grupos" | "encuentros">("grupos");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingGrupo, setEditingGrupo] = useState<Grupo | null>(null);
  const [programa, setPrograma] = useState("IT2iD");
  const [periodo, setPeriodo] = useState("01");
  const [letra, setLetra] = useState("A");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [mascaraTarget, setMascaraTarget] = useState<Encuentro | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [allGrps, filteredGrps, asigs, docs, encs, total] = await Promise.all([
        listGrupos(),
        listGrupos(periodoFilter || undefined),
        listAsignaturas(),
        listDocentes(),
        listEncuentros(),
        bulkDeleteCount("grupos"),
      ]);
      setTotalGrupos(total);
      const periodosSet = Array.from(
        new Set(allGrps.map((g) => g.periodo)),
      ).sort();
      setAllGruposPeriodos(periodosSet);
      setGrupos(filteredGrps);
      setAsignaturas(asigs);
      setDocentes(docs);
      setEncuentros(encs);

      setSelectedId((prev) => {
        if (prev && filteredGrps.some((g) => g.id === prev)) return prev;
        return filteredGrps[0]?.id ?? null;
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

  const selectedGrupo = grupos.find((g) => g.id === selectedId) ?? null;

  function openCreateModal() {
    setEditingGrupo(null);
    setPrograma("IT2iD");
    setPeriodo(periodoFilter || "01");
    setLetra("A");
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(grupo: Grupo) {
    setEditingGrupo(grupo);
    setPrograma(grupo.programa);
    setPeriodo(grupo.periodo);
    setLetra(grupo.letra);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmitGrupo(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const payload = {
        programa: programa.trim(),
        periodo: periodo.trim(),
        letra: letra.trim().toUpperCase(),
      };
      const saved = editingGrupo
        ? await updateGrupo(editingGrupo.id, payload)
        : await createGrupo(payload);
      await loadAll();
      setSelectedId(saved.id);
      setModalOpen(false);
    } catch (err) {
      setFormError(String(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteGrupo(grupo: Grupo) {
    setError(null);
    try {
      await deleteGrupo(grupo.id);
      await loadAll();
    } catch (err) {
      setError(String(err));
    }
  }

  const previewId = `${programa.trim() || "PE"}.${
    periodo.trim() ? formatPeriodo(periodo) : "00"
  }.${letra.trim().toUpperCase() || "A"}`;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-5 py-4 shadow-xs">
        <div>
          <h1 className="text-lg font-semibold text-[var(--text-main)]">
            Grupos y encuentros
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Identidad del grupo: PE.Periodo.Letra · Periodo obligatorio · Carga
            máxima 40 h/semana
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setPageTab("grupos")}
              className={`cursor-pointer rounded-lg px-3 py-1.5 font-medium ${
                pageTab === "grupos"
                  ? "bg-white text-[var(--text-main)] shadow-xs"
                  : "text-[var(--text-muted)]"
              }`}
            >
              Por grupo ({grupos.length})
            </button>
            <button
              type="button"
              onClick={() => setPageTab("encuentros")}
              className={`cursor-pointer rounded-lg px-3 py-1.5 font-medium ${
                pageTab === "encuentros"
                  ? "bg-white text-[var(--text-main)] shadow-xs"
                  : "text-[var(--text-muted)]"
              }`}
            >
              Todos los encuentros ({encuentros.length})
            </button>
          </div>
          {pageTab === "encuentros" ? (
            <BulkDeleteButton label="Eliminar todos los encuentros" itemLabel="encuentros" itemLabelSingular="encuentro" count={encuentros.length} disabled={loading} onConfirm={async () => { await bulkDelete("encuentros"); await loadAll(); }} />
          ) : (
            <div className="flex flex-wrap gap-2">
              <BulkDeleteButton label="Eliminar todos los grupos" itemLabel="grupos" itemLabelSingular="grupo" count={totalGrupos} disabled={loading} onConfirm={async () => { await bulkDelete("grupos"); await loadAll(); }} />
              <Button variant="primary" onClick={openCreateModal}>
                <Plus className="h-3.5 w-3.5" />
                Nuevo grupo
              </Button>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {pageTab === "encuentros" ? (
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-xs">
          <EncuentrosSection
            grupos={grupos}
            asignaturas={asignaturas}
            docentes={docentes}
            encuentros={encuentros}
            onRefresh={loadAll}
            onInspectMascara={setMascaraTarget}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 shadow-xs lg:col-span-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">
                Periodo:
              </span>
              <button
                type="button"
                onClick={() => setPeriodoFilter("")}
                className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  periodoFilter === ""
                    ? "bg-[var(--navy-primary)] text-white"
                    : "bg-[#faf9f6] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                }`}
              >
                Todos
              </button>
              {allGruposPeriodos.map((p) => (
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
                  {p}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="p-4 text-center text-xs text-[var(--text-muted)]">
                Cargando grupos...
              </div>
            ) : grupos.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-soft)] bg-[#faf9f6] p-6 text-center text-xs text-[var(--text-muted)]">
                No hay grupos registrados
                {periodoFilter ? ` en el periodo ${periodoFilter}` : ""}.
              </div>
            ) : (
              <ul className="motion-stagger-list flex flex-col gap-2">
                {grupos.map((g) => {
                  const active = g.id === selectedGrupo?.id;
                  return (
                    <li
                      key={g.id}
                      className={`motion-card flex items-center justify-between gap-2 rounded-xl border p-3 transition-colors ${
                        active
                          ? "border-[var(--navy-primary)] bg-[#f4f7fb]"
                          : "border-[var(--border-soft)] bg-white hover:bg-[#faf9f6]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedId(g.id)}
                        className="flex min-w-0 flex-1 cursor-pointer flex-col items-start gap-1 text-left"
                      >
                        <GrupoBadge id={g.id} cargaTotal={g.carga_total} />
                        <span className="text-[11px] text-[var(--text-muted)]">
                          PE {g.programa} · Periodo {g.periodo} ·{" "}
                          {g.num_encuentros} asignatura(s)
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openEditModal(g)}
                          title="Editar grupo"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDeleteGrupo(g)}
                          title="Eliminar grupo"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-xs lg:col-span-8">
            {!selectedGrupo ? (
              <div className="flex h-full min-h-48 items-center justify-center text-xs text-[var(--text-muted)]">
                Crea o selecciona un grupo para gestionar sus encuentros y
                disponibilidad.
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-soft)] pb-3">
                  <div className="flex items-center gap-3">
                    <GrupoBadge
                      id={selectedGrupo.id}
                      cargaTotal={selectedGrupo.carga_total}
                    />
                    <span className="text-xs text-[var(--text-muted)]">
                      Periodo {selectedGrupo.periodo} ·{" "}
                      {selectedGrupo.num_encuentros} encuentro(s)
                    </span>
                  </div>
                  <div className="flex rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setDetailTab("encuentros")}
                      className={`cursor-pointer rounded-lg px-3 py-1 font-medium ${
                        detailTab === "encuentros"
                          ? "bg-white text-[var(--text-main)] shadow-xs"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      Encuentros
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab("disponibilidad")}
                      className={`cursor-pointer rounded-lg px-3 py-1 font-medium ${
                        detailTab === "disponibilidad"
                          ? "bg-white text-[var(--text-main)] shadow-xs"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      Disponibilidad 5×8
                    </button>
                  </div>
                </div>

                {detailTab === "encuentros" ? (
                  <EncuentrosSection
                    grupoSeleccionado={selectedGrupo}
                    grupos={grupos}
                    asignaturas={asignaturas}
                    docentes={docentes}
                    encuentros={encuentros}
                    onRefresh={loadAll}
                    onInspectMascara={setMascaraTarget}
                  />
                ) : (
                  renderDisponibilidad({
                    entidadTipo: "grupo",
                    entidadId: selectedGrupo.id,
                    entidadNombre: selectedGrupo.id,
                    onSaved: () => void loadAll(),
                  })
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editingGrupo ? `Editar grupo ${editingGrupo.id}` : "Nuevo grupo"}
        subtitle="El identificador del grupo se construye como PE.Periodo.Letra."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmitGrupo} className="flex flex-col gap-3 text-xs">
          <div className="rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] px-3 py-2">
            Vista previa del ID:{" "}
            <strong className="font-mono text-[var(--text-main)]">
              {previewId}
            </strong>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-medium text-[var(--text-main)]">
              Programa educativo (PE) *
            </span>
            <input
              type="text"
              required
              value={programa}
              onChange={(e) => setPrograma(e.target.value)}
              placeholder="Ej. IT2iD"
              className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-medium text-[var(--text-main)]">
                Periodo (obligatorio) *
              </span>
              <input
                type="text"
                required
                value={periodo}
                onChange={(e) => setPeriodo(e.target.value)}
                placeholder="Ej. 01, 04, 07"
                className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-[var(--text-main)]">
                Letra *
              </span>
              <input
                type="text"
                required
                maxLength={4}
                value={letra}
                onChange={(e) => setLetra(e.target.value.toUpperCase())}
                placeholder="Ej. A"
                className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs"
              />
            </label>
          </div>

          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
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
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? "Guardando..." : "Guardar grupo"}
            </Button>
          </div>
        </form>
      </Modal>

      {renderMascaraEncuentro({
        open: mascaraTarget !== null,
        encuentroId: mascaraTarget?.id ?? null,
        titulo: mascaraTarget
          ? `${mascaraTarget.grupo_id} · ${mascaraTarget.asignatura_nombre} (${mascaraTarget.docente_nombre})`
          : "",
        onClose: () => setMascaraTarget(null),
      })}
    </section>
  );
}
