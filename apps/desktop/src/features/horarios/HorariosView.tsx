import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  AlertTriangle,
  CheckCircle2,
  GitCompare,
  History,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Send,
  X,
} from "../../components/icons";
import { useAppStore } from "../../app/store";
import { KpiPanel } from "../../components/KpiPanel";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Modal";
import { runTrackedGeneration } from "../../lib/generation";
import {
  colocarCelda,
  crearBorradorVacio,
  getHorarioVersion,
  isTauriRuntime,
  listAsignaturas,
  listDocentes,
  listGrupos,
  listVersionesHorario,
  moverCelda,
  publicarVersion,
  quitarCelda,
  restaurarVersion,
  setBloqueoCelda,
} from "../../lib/tauri";
import type {
  Asignatura,
  Docente,
  Grupo,
  HorarioContextoVersion,
  HorarioVersionResumen,
} from "../../lib/types";
import { DetailPanel } from "./DetailPanel";
import { HorarioGrid, type HorarioViewMode } from "./HorarioGrid";
import { calcularKpisGrupo } from "./kpis";
import { Palette } from "./Palette";
import { validarMovimientoEnCliente } from "./validacionCliente";
import { VersionCompareModal } from "./VersionCompareModal";

type ActiveDragPayload =
  | { kind: "palette"; encuentroId: string }
  | { kind: "cell"; encuentroId: string; fromDia: number; fromHora: number };

const VIEW_TABS = [
  { id: "grupo", label: "Por grupo" },
  { id: "docente", label: "Por docente" },
  { id: "asignatura", label: "Por asignatura" },
] as const;

export function HorariosView() {
  const selectedVersionId = useAppStore((s) => s.selectedVersionId);
  const setSelectedVersionId = useAppStore((s) => s.setSelectedVersionId);
  const setMotionPause = useAppStore((s) => s.setMotionPause);
  const activeGeneration = useAppStore((s) => s.activeGeneration);

  const [versiones, setVersiones] = useState<HorarioVersionResumen[]>([]);
  const [contexto, setContexto] = useState<HorarioContextoVersion | null>(null);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [docentes, setDocentes] = useState<Docente[]>([]);
  const [asignaturas, setAsignaturas] = useState<Asignatura[]>([]);

  const [viewMode, setViewMode] = useState<HorarioViewMode>("grupo");
  const [periodoFilter, setPeriodoFilter] = useState<string>("");
  const [selectedGrupoId, setSelectedGrupoId] = useState<string>("");
  const [selectedDocenteId, setSelectedDocenteId] = useState<string>("");
  const [selectedAsigId, setSelectedAsigId] = useState<string>("");

  const [selectedSlot, setSelectedSlot] = useState<{
    dia: number;
    hora: number;
  } | null>(null);
  const [paletteEncuentroId, setPaletteEncuentroId] = useState<string | null>(
    null,
  );
  const [movingOrigin, setMovingOrigin] = useState<{
    encuentroId: string;
    dia: number;
    hora: number;
  } | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveDragPayload | null>(null);

  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [compareOpen, setCompareOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  const loadAll = useCallback(
    async (preferredVersionId?: string | null) => {
      setLoading(true);
      try {
        const [vers, grps, docs, asigs] = await Promise.all([
          listVersionesHorario(),
          listGrupos(),
          listDocentes(),
          listAsignaturas(),
        ]);
        setVersiones(vers);
        setGrupos(grps);
        setDocentes(docs);
        setAsignaturas(asigs);

        const candidateId = preferredVersionId ?? selectedVersionId;
        const targetVersion =
          vers.find((v) => v.id === candidateId) ??
          vers.find((v) => v.estado === "borrador") ??
          vers[0] ??
          null;

        if (targetVersion) {
          if (targetVersion.id !== selectedVersionId) {
            setSelectedVersionId(targetVersion.id);
          }
          const ctx = await getHorarioVersion(targetVersion.id);
          setContexto(ctx);
        } else {
          setContexto(null);
        }
      } catch (err) {
        setConflictError(String(err));
      } finally {
        setLoading(false);
      }
    },
    [selectedVersionId, setSelectedVersionId],
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    setMotionPause("arrastre", activeDrag !== null);
    return () => setMotionPause("arrastre", false);
  }, [activeDrag, setMotionPause]);

  const activeVersion = contexto?.version ?? null;
  const isEditable = activeVersion?.estado === "borrador";

  const periodos = useMemo(
    () => Array.from(new Set(grupos.map((g) => g.periodo))).sort(),
    [grupos],
  );

  const filteredGrupos = useMemo(
    () =>
      periodoFilter
        ? grupos.filter((g) => g.periodo === periodoFilter)
        : grupos,
    [grupos, periodoFilter],
  );

  useEffect(() => {
    if (
      filteredGrupos.length > 0 &&
      !filteredGrupos.some((g) => g.id === selectedGrupoId)
    ) {
      setSelectedGrupoId(filteredGrupos[0].id);
    } else if (filteredGrupos.length === 0) {
      setSelectedGrupoId("");
    }
  }, [filteredGrupos, selectedGrupoId]);

  useEffect(() => {
    if (
      docentes.length > 0 &&
      !docentes.some((d) => d.id === selectedDocenteId)
    ) {
      setSelectedDocenteId(docentes[0].id);
    }
  }, [docentes, selectedDocenteId]);

  useEffect(() => {
    if (
      asignaturas.length > 0 &&
      !asignaturas.some((a) => a.id === selectedAsigId)
    ) {
      setSelectedAsigId(asignaturas[0].id);
    }
  }, [asignaturas, selectedAsigId]);

  const allCeldas = contexto?.celdas ?? [];
  const allBloqueos = contexto?.bloqueos ?? [];
  const allEncuentros = contexto?.encuentros ?? [];
  const mascarasFe = contexto?.mascaras_fe ?? {};

  const visibleCeldas = useMemo(() => {
    if (viewMode === "grupo") {
      return selectedGrupoId
        ? allCeldas.filter((c) => c.grupo_id === selectedGrupoId)
        : [];
    }
    if (viewMode === "docente") {
      return selectedDocenteId
        ? allCeldas.filter((c) => c.docente_id === selectedDocenteId)
        : [];
    }
    return selectedAsigId
      ? allCeldas.filter((c) => c.asignatura_id === selectedAsigId)
      : [];
  }, [
    allCeldas,
    viewMode,
    selectedGrupoId,
    selectedDocenteId,
    selectedAsigId,
  ]);

  const encuentrosGrupo = useMemo(
    () =>
      selectedGrupoId
        ? allEncuentros.filter((e) => e.grupo_id === selectedGrupoId)
        : [],
    [allEncuentros, selectedGrupoId],
  );

  const marcasAcople = useMemo(() => {
    if (viewMode !== "grupo" || !selectedGrupoId) return [];
    const byId = new Map(allEncuentros.map((item) => [item.id, item]));
    return allCeldas.flatMap((cell) => {
      const source = byId.get(cell.encuentro_id);
      return source?.grupo_acoplado_id === selectedGrupoId
        ? [{
            dia: cell.dia,
            hora: cell.hora,
            etiqueta: `Acople: ${source.asignatura_nombre} (${source.grupo_id})`,
          }]
        : [];
    });
  }, [viewMode, selectedGrupoId, allCeldas, allEncuentros]);

  const visibleBloqueos = useMemo(() => {
    if (viewMode !== "grupo") return [];
    const encIds = new Set(encuentrosGrupo.map((e) => e.id));
    return allBloqueos.filter((b) => encIds.has(b.encuentro_id));
  }, [allBloqueos, encuentrosGrupo, viewMode]);

  const grupoClientKpis = useMemo(
    () =>
      viewMode === "grupo" ? calcularKpisGrupo(visibleCeldas) : null,
    [visibleCeldas, viewMode],
  );

  const selectedCell = useMemo(() => {
    if (!selectedSlot) return null;
    return (
      visibleCeldas.find(
        (c) => c.dia === selectedSlot.dia && c.hora === selectedSlot.hora,
      ) ?? null
    );
  }, [visibleCeldas, selectedSlot]);

  const totalHorasEsperadas = grupos.reduce((s, g) => s + g.carga_total, 0);

  function refreshVersionesList() {
    listVersionesHorario()
      .then(setVersiones)
      .catch(() => {});
  }

  async function attemptPlace(encuentroId: string, dia: number, hora: number) {
    if (!activeVersion || !isEditable) return;
    const enc = allEncuentros.find((e) => e.id === encuentroId);
    if (!enc) return;

    const check = validarMovimientoEnCliente({
      encuentro: enc,
      encuentros: allEncuentros,
      celdas: allCeldas,
      bloqueos: allBloqueos,
      mascarasFe,
      toDia: dia,
      toHora: hora,
      fromSlot: null,
    });
    if (!check.ok) {
      setConflictError(check.motivo ?? "Movimiento inválido.");
      return;
    }

    setBusyAction(true);
    setConflictError(null);
    setNotice(null);
    try {
      const updated = await colocarCelda(activeVersion.id, encuentroId, dia, hora);
      setContexto(updated);
      setPaletteEncuentroId(null);
      setSelectedSlot({ dia, hora });
      refreshVersionesList();
    } catch (err) {
      setConflictError(String(err));
    } finally {
      setBusyAction(false);
    }
  }

  async function attemptMove(
    encuentroId: string,
    fromDia: number,
    fromHora: number,
    toDia: number,
    toHora: number,
  ) {
    if (!activeVersion || !isEditable) return;
    if (fromDia === toDia && fromHora === toHora) {
      setMovingOrigin(null);
      return;
    }
    const enc = allEncuentros.find((e) => e.id === encuentroId);
    if (!enc) return;

    const check = validarMovimientoEnCliente({
      encuentro: enc,
      encuentros: allEncuentros,
      celdas: allCeldas,
      bloqueos: allBloqueos,
      mascarasFe,
      toDia,
      toHora,
      fromSlot: { dia: fromDia, hora: fromHora },
    });
    if (!check.ok) {
      setConflictError(check.motivo ?? "Movimiento inválido.");
      return;
    }

    setBusyAction(true);
    setConflictError(null);
    setNotice(null);
    try {
      const updated = await moverCelda(
        activeVersion.id,
        encuentroId,
        fromDia,
        fromHora,
        toDia,
        toHora,
      );
      setContexto(updated);
      setMovingOrigin(null);
      setSelectedSlot({ dia: toDia, hora: toHora });
      refreshVersionesList();
    } catch (err) {
      setConflictError(String(err));
    } finally {
      setBusyAction(false);
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const data = event.active.data.current as ActiveDragPayload | undefined;
    if (data) {
      setActiveDrag(data);
      setConflictError(null);
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    const dragData = activeDrag;
    setActiveDrag(null);
    if (!dragData || !event.over) return;

    const overData = event.over.data.current as
      | { dia?: number; hora?: number }
      | undefined;
    if (!overData?.dia || !overData?.hora) return;

    if (dragData.kind === "palette") {
      void attemptPlace(dragData.encuentroId, overData.dia, overData.hora);
    } else {
      void attemptMove(
        dragData.encuentroId,
        dragData.fromDia,
        dragData.fromHora,
        overData.dia,
        overData.hora,
      );
    }
  }

  function getHoverConflict(dia: number, hora: number): string | null {
    if (!isEditable || viewMode !== "grupo") return null;

    let encId: string | null = null;
    let fromSlot: { dia: number; hora: number } | null = null;

    if (activeDrag) {
      encId = activeDrag.encuentroId;
      if (activeDrag.kind === "cell") {
        fromSlot = { dia: activeDrag.fromDia, hora: activeDrag.fromHora };
      }
    } else if (movingOrigin) {
      encId = movingOrigin.encuentroId;
      fromSlot = { dia: movingOrigin.dia, hora: movingOrigin.hora };
    } else if (paletteEncuentroId) {
      encId = paletteEncuentroId;
    }

    if (!encId) return null;
    const enc = allEncuentros.find((e) => e.id === encId);
    if (!enc) return null;

    const res = validarMovimientoEnCliente({
      encuentro: enc,
      encuentros: allEncuentros,
      celdas: allCeldas,
      bloqueos: allBloqueos,
      mascarasFe,
      toDia: dia,
      toHora: hora,
      fromSlot,
    });
    return res.ok ? null : (res.motivo ?? "Conflicto");
  }

  function handleSelectSlot(
    dia: number,
    hora: number,
    cell: HorarioContextoVersion["celdas"][number] | null,
  ) {
    setConflictError(null);
    if (isEditable && viewMode === "grupo") {
      if (movingOrigin) {
        void attemptMove(
          movingOrigin.encuentroId,
          movingOrigin.dia,
          movingOrigin.hora,
          dia,
          hora,
        );
        return;
      }
      if (paletteEncuentroId && !cell) {
        void attemptPlace(paletteEncuentroId, dia, hora);
        return;
      }
    }
    setSelectedSlot({ dia, hora });
  }

  async function handleCrearBorrador() {
    setBusyAction(true);
    setConflictError(null);
    setNotice(null);
    try {
      const created = await crearBorradorVacio();
      setSelectedVersionId(created.id);
      await loadAll(created.id);
      setNotice(`Borrador '${created.nombre}' creado.`);
    } catch (err) {
      setConflictError(String(err));
    } finally {
      setBusyAction(false);
    }
  }

  async function handlePublicar() {
    if (!activeVersion || !isEditable) return;
    setBusyAction(true);
    setConflictError(null);
    setNotice(null);
    try {
      const pub = await publicarVersion(activeVersion.id);
      await loadAll(pub.id);
      setNotice(`Versión '${pub.nombre}' publicada como vigente.`);
    } catch (err) {
      setConflictError(String(err));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRestaurar(versionId: string) {
    setBusyAction(true);
    setConflictError(null);
    setNotice(null);
    try {
      const restored = await restaurarVersion(versionId);
      setSelectedVersionId(restored.id);
      setRestoreOpen(false);
      await loadAll(restored.id);
      setNotice(
        `Se restauró '${restored.nombre}' como nuevo borrador editable.`,
      );
    } catch (err) {
      setConflictError(String(err));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRegenerarConPins() {
    if (useAppStore.getState().activeGeneration) return;
    setBusyAction(true);
    setConflictError(null);
    setNotice(null);
    try {
      const res = await runTrackedGeneration({
        source_version_id: activeVersion?.id ?? null,
        fase1_time_limit_seconds: 30,
        time_limit_seconds: 120,
      });
      if (res.solver_output.estado === "INFEASIBLE") {
        const msg = res.solver_output.conflictos
          .map((c) => c.detalle)
          .join(" | ");
        setConflictError(
          `Re-generación infactible con los pins/bloqueos actuales: ${msg}`,
        );
      } else if (res.version) {
        setSelectedVersionId(res.version.id);
        await loadAll(res.version.id);
        setNotice(
          `Nueva versión '${res.version.nombre}' generada respetando los pins y bloqueos activos.`,
        );
      }
    } catch (err) {
      setConflictError(String(err));
    } finally {
      setBusyAction(false);
    }
  }

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveDrag(null)}
    >
      <section className="flex flex-col gap-4">
        <div className="horario-subnav flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-5 py-4 shadow-xs">
          <div>
            <h1 className="text-lg font-semibold text-[var(--text-main)]">
              Horario semanal
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              {viewMode === "grupo"
                ? `Vista primaria por grupo · ${selectedGrupoId || "Sin grupo"}`
                : viewMode === "docente"
                  ? "Vista derivada por docente (misma asignación reagrupada)"
                  : "Vista derivada por asignatura (misma asignación reagrupada)"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div
              className="horario-view-tabs relative grid grid-cols-3 rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] p-0.5"
            >
              <span
                className="view-tabs-indicator"
                style={{
                  transform: `translateX(${VIEW_TABS.findIndex((tab) => tab.id === viewMode) * 100}%)`,
                }}
                aria-hidden="true"
              />
              {VIEW_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setViewMode(tab.id);
                    setSelectedSlot(null);
                    setMovingOrigin(null);
                    setPaletteEncuentroId(null);
                  }}
                  className={`horario-view-tab relative z-10 cursor-pointer rounded-lg px-3 py-1.5 text-center font-medium ${viewMode === tab.id ? "is-active" : ""} ${
                    viewMode === tab.id
                      ? "text-[#111214]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {versiones.length > 0 && (
              <select
                aria-label="Versión de horario"
                value={activeVersion?.id ?? ""}
                onChange={(e) => {
                  setSelectedVersionId(e.target.value);
                  setMovingOrigin(null);
                  setPaletteEncuentroId(null);
                  setSelectedSlot(null);
                }}
                className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-1.5 font-medium text-[var(--text-main)]"
              >
                {versiones.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.nombre} ({v.estado})
                  </option>
                ))}
              </select>
            )}

            <span className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-app)] px-3 py-1 font-medium text-[var(--text-muted)]">
              {activeVersion ? activeVersion.estado : "Sin versión"} ·{" "}
              {allCeldas.length}/{totalHorasEsperadas} h
            </span>
          </div>
        </div>

        <div data-guide="schedule-actions" className="horario-actions-toolbar flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-4 py-3 text-xs shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            {viewMode === "grupo" && (
              <>
                {periodos.length > 0 && (
                  <select
                    aria-label="Filtrar por periodo"
                    value={periodoFilter}
                    onChange={(e) => setPeriodoFilter(e.target.value)}
                    className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-1.5"
                  >
                    <option value="">Todos los periodos</option>
                    {periodos.map((p) => (
                      <option key={p} value={p}>
                        Periodo {p}
                      </option>
                    ))}
                  </select>
                )}
                {filteredGrupos.length > 0 && (
                  <select
                    aria-label="Seleccionar grupo"
                    value={selectedGrupoId}
                    onChange={(e) => {
                      setSelectedGrupoId(e.target.value);
                      setSelectedSlot(null);
                      setMovingOrigin(null);
                      setPaletteEncuentroId(null);
                    }}
                    className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-1.5 font-semibold"
                  >
                    {filteredGrupos.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.id} ({g.carga_total} h)
                      </option>
                    ))}
                  </select>
                )}
              </>
            )}

            {viewMode === "docente" && docentes.length > 0 && (
              <select
                aria-label="Seleccionar docente"
                value={selectedDocenteId}
                onChange={(e) => {
                  setSelectedDocenteId(e.target.value);
                  setSelectedSlot(null);
                }}
                className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-1.5 font-semibold"
              >
                {docentes.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nombre} ({d.carga_asignada} h)
                  </option>
                ))}
              </select>
            )}

            {viewMode === "asignatura" && asignaturas.length > 0 && (
              <select
                aria-label="Seleccionar asignatura"
                value={selectedAsigId}
                onChange={(e) => {
                  setSelectedAsigId(e.target.value);
                  setSelectedSlot(null);
                }}
                className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-1.5 font-semibold"
              >
                {asignaturas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={busyAction || !isTauriRuntime()}
              onClick={() => void handleCrearBorrador()}
            >
              <Plus className="h-3.5 w-3.5" />
              Nuevo borrador
            </Button>
            {activeVersion && (
              <Button
                size="sm"
                variant="secondary"
                disabled={busyAction || Boolean(activeGeneration) || !isTauriRuntime()}
                onClick={() => void handleRegenerarConPins()}
              >
                <Play className="h-3.5 w-3.5" />
                {activeGeneration ? "Generación en curso..." : "Re-generar con pins"}
              </Button>
            )}
            {versiones.length >= 2 && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setCompareOpen(true)}
              >
                <GitCompare className="h-3.5 w-3.5" />
                Comparar
              </Button>
            )}
            {versiones.length > 0 && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setRestoreOpen(true)}
              >
                <History className="h-3.5 w-3.5" />
                Restaurar / Deshacer
              </Button>
            )}
            {isEditable && activeVersion && (
              <Button
                size="sm"
                variant="primary"
                disabled={busyAction}
                onClick={() => void handlePublicar()}
              >
                <Send className="h-3.5 w-3.5" />
                Publicar
              </Button>
            )}
          </div>
        </div>

        {activeVersion && !isEditable && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-white px-4 py-2.5 text-xs text-[var(--text-main)]">
            <span className="flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0" />
              Esta versión está <strong>{activeVersion.estado}</strong> y no se
              puede sobrescribir. Pulsa &ldquo;Restaurar / Deshacer&rdquo; para
              editar una copia en borrador.
            </span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void handleRestaurar(activeVersion.id)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Editar copia en borrador
            </Button>
          </div>
        )}

        {(movingOrigin || paletteEncuentroId) && isEditable && viewMode === "grupo" && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-white px-4 py-2 text-xs text-[var(--text-main)]">
            <span>
              {movingOrigin
                ? "Modo mover activo: haz clic en la celda destino de la cuadrícula."
                : "Ficha seleccionada: haz clic en una celda vacía para colocarla."}
            </span>
            <button
              type="button"
              onClick={() => {
                setMovingOrigin(null);
                setPaletteEncuentroId(null);
              }}
              className="cursor-pointer rounded-md p-1 hover:bg-[var(--bg-app)]"
              aria-label="Cancelar selección"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {conflictError && (
          <div className="flex items-start justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{conflictError}</span>
            </div>
            <button
              type="button"
              onClick={() => setConflictError(null)}
              className="cursor-pointer rounded p-0.5 hover:bg-rose-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {notice && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {notice}
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="cursor-pointer rounded p-0.5 hover:bg-emerald-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 text-center text-xs text-[var(--text-muted)]">
            Cargando horario...
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 2xl:grid-cols-12">
              <div className="flex flex-col gap-3 xl:col-span-9">
                {grupoClientKpis && selectedGrupoId && (
                  <div className="horario-kpi-summary flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-white px-4 py-2 text-xs">
                    <span className="font-semibold text-[var(--text-main)]">
                      {selectedGrupoId} (resumen visual):
                    </span>
                    <div className="horario-kpi-summary-values flex min-w-0 flex-wrap gap-3 text-[11px] text-[var(--text-muted)]">
                      <span>
                        Bloques 2 h:{" "}
                        <strong className="text-[var(--text-main)]">
                          {(grupoClientKpis.pctBloques2h * 100).toFixed(1)} %
                        </strong>
                      </span>
                      <span>
                        Huecos internos:{" "}
                        <strong className="text-[var(--text-main)]">
                          {grupoClientKpis.huecosInternos}
                        </strong>
                      </span>
                      <span>
                        Sueltas evitables:{" "}
                        <strong className="text-[var(--text-main)]">
                          {grupoClientKpis.sueltasEvitables}
                        </strong>
                      </span>
                      <span>
                        Carga L–V:{" "}
                        <strong className="font-mono text-[var(--text-main)]">
                          {grupoClientKpis.cargaPorDia.join(" / ")}
                        </strong>
                      </span>
                    </div>
                  </div>
                )}

                <HorarioGrid
                  key={viewMode}
                  mode={viewMode}
                  celdas={visibleCeldas}
                  acoples={marcasAcople}
                  bloqueos={visibleBloqueos}
                  editable={Boolean(isEditable)}
                  selectedSlot={selectedSlot}
                  pendingClickMode={Boolean(movingOrigin || paletteEncuentroId)}
                  onSelectSlot={handleSelectSlot}
                  getHoverConflict={getHoverConflict}
                />

                {viewMode === "grupo" && activeVersion && (
                  <Palette
                    grupoId={selectedGrupoId}
                    encuentrosGrupo={encuentrosGrupo}
                    celdasGrupo={visibleCeldas}
                    editable={Boolean(isEditable)}
                    selectedEncuentroId={paletteEncuentroId}
                    onSelectEncuentro={(id) => {
                      setMovingOrigin(null);
                      setPaletteEncuentroId(id);
                    }}
                  />
                )}
              </div>

              <div data-guide="schedule-detail" className="xl:col-span-3">
                <DetailPanel
                  editable={Boolean(isEditable) && viewMode === "grupo"}
                  grupoId={selectedGrupoId}
                  selectedSlot={selectedSlot}
                  selectedCell={selectedCell}
                  encuentrosGrupo={encuentrosGrupo}
                  celdasAll={allCeldas}
                  bloqueos={allBloqueos}
                  movingOrigin={movingOrigin}
                  onStartMoveByClick={(celda) => {
                    setPaletteEncuentroId(null);
                    setMovingOrigin({
                      encuentroId: celda.encuentro_id,
                      dia: celda.dia,
                      hora: celda.hora,
                    });
                  }}
                  onCancelMoveByClick={() => setMovingOrigin(null)}
                  onQuitar={async (celda) => {
                    if (!activeVersion) return;
                    setBusyAction(true);
                    setConflictError(null);
                    try {
                      const updated = await quitarCelda(
                        activeVersion.id,
                        celda.encuentro_id,
                        celda.dia,
                        celda.hora,
                      );
                      setContexto(updated);
                      refreshVersionesList();
                    } catch (err) {
                      setConflictError(String(err));
                    } finally {
                      setBusyAction(false);
                    }
                  }}
                  onTogglePin={async (celda, currentlyPinned) => {
                    if (!activeVersion) return;
                    setBusyAction(true);
                    setConflictError(null);
                    try {
                      const updated = await setBloqueoCelda(
                        activeVersion.id,
                        celda.encuentro_id,
                        celda.dia,
                        celda.hora,
                        currentlyPinned ? null : "pin",
                      );
                      setContexto(updated);
                    } catch (err) {
                      setConflictError(String(err));
                    } finally {
                      setBusyAction(false);
                    }
                  }}
                  onToggleProhibido={async (
                    encId,
                    dia,
                    hora,
                    currentlyProhibited,
                  ) => {
                    if (!activeVersion) return;
                    setBusyAction(true);
                    setConflictError(null);
                    try {
                      const updated = await setBloqueoCelda(
                        activeVersion.id,
                        encId,
                        dia,
                        hora,
                        currentlyProhibited ? null : "prohibido",
                      );
                      setContexto(updated);
                    } catch (err) {
                      setConflictError(String(err));
                    } finally {
                      setBusyAction(false);
                    }
                  }}
                />
              </div>
            </div>

            <KpiPanel
              kpis={activeVersion?.kpis ?? null}
              gap={activeVersion?.gap ?? null}
              solverEstado={activeVersion?.solver_estado ?? null}
              violacionesBlandas={activeVersion?.violaciones_blandas ?? []}
              titulo="Calidad global de la versión"
              subtitulo={
                activeVersion
                  ? `${activeVersion.nombre} (${activeVersion.estado})`
                  : ""
              }
            />
          </>
        )}

        <VersionCompareModal
          open={compareOpen}
          versiones={versiones}
          initialVersionAId={activeVersion?.id ?? null}
          onClose={() => setCompareOpen(false)}
        />

        <Modal
          open={restoreOpen}
          title="Restaurar o deshacer a una versión anterior"
          subtitle="Crea un nuevo borrador editable con las celdas y pins de la versión elegida, sin borrar ni modificar la historia."
          onClose={() => setRestoreOpen(false)}
        >
          <ul className="flex flex-col gap-2 text-xs">
            {versiones.map((v) => (
              <li
                key={v.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] px-3 py-2.5"
              >
                <div>
                  <div className="font-semibold text-[var(--text-main)]">
                    {v.nombre}{" "}
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium capitalize">
                      {v.estado}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {v.total_celdas} celdas · {v.creada_en}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busyAction}
                  onClick={() => void handleRestaurar(v.id)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restaurar
                </Button>
              </li>
            ))}
          </ul>
        </Modal>
      </section>
    </DndContext>
  );
}
