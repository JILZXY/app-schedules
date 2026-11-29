import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppStore } from "../../app/store";
import { KpiPanel } from "../../components/KpiPanel";
import { getCeldasVersion, listGrupos, listVersionesHorario } from "../../lib/tauri";
import type {
  CeldaVersion,
  Grupo,
  HorarioVersionResumen,
} from "../../lib/types";
import { HorarioGrid } from "./HorarioGrid";
import { calcularKpisGrupo } from "./kpis";

export function HorariosView() {
  const selectedVersionId = useAppStore((s) => s.selectedVersionId);
  const setSelectedVersionId = useAppStore((s) => s.setSelectedVersionId);

  const [versiones, setVersiones] = useState<HorarioVersionResumen[]>([]);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [celdas, setCeldas] = useState<CeldaVersion[]>([]);
  const [periodoFilter, setPeriodoFilter] = useState<string>("");
  const [selectedGrupoId, setSelectedGrupoId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBase = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [vers, grps] = await Promise.all([
        listVersionesHorario(),
        listGrupos(),
      ]);
      setVersiones(vers);
      setGrupos(grps);

      const targetVersion =
        vers.find((v) => v.id === selectedVersionId) ?? vers[0] ?? null;
      if (targetVersion && targetVersion.id !== selectedVersionId) {
        setSelectedVersionId(targetVersion.id);
      }

      if (targetVersion) {
        const versionCells = await getCeldasVersion(targetVersion.id);
        setCeldas(versionCells);
      } else {
        setCeldas([]);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [selectedVersionId, setSelectedVersionId]);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  const activeVersion = useMemo(
    () => versiones.find((v) => v.id === selectedVersionId) ?? versiones[0] ?? null,
    [versiones, selectedVersionId],
  );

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

  const celdasGrupo = useMemo(
    () =>
      selectedGrupoId
        ? celdas.filter((c) => c.grupo_id === selectedGrupoId)
        : [],
    [celdas, selectedGrupoId],
  );

  const grupoClientKpis = useMemo(
    () => calcularKpisGrupo(celdasGrupo),
    [celdasGrupo],
  );

  const totalHorasEsperadas = grupos.reduce((s, g) => s + g.carga_total, 0);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-5 py-4 shadow-xs">
        <div>
          <h1 className="text-lg font-semibold text-[var(--text-main)]">
            Horario semanal
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Vista primaria por grupo{" "}
            {selectedGrupoId ? `· ${selectedGrupoId}` : "· Sin grupo seleccionado"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {versiones.length > 0 && (
            <select
              aria-label="Versión de horario"
              value={activeVersion?.id ?? ""}
              onChange={(e) => setSelectedVersionId(e.target.value)}
              className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--text-main)]"
            >
              {versiones.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nombre} ({v.estado})
                </option>
              ))}
            </select>
          )}

          {periodos.length > 0 && (
            <select
              aria-label="Filtrar por periodo"
              value={periodoFilter}
              onChange={(e) => setPeriodoFilter(e.target.value)}
              className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-1.5 text-xs text-[var(--text-main)]"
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
              onChange={(e) => setSelectedGrupoId(e.target.value)}
              className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--text-main)]"
            >
              {filteredGrupos.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.id} ({g.carga_total} h)
                </option>
              ))}
            </select>
          )}

          <span className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-app)] px-3 py-1 font-medium text-[var(--text-muted)]">
            {activeVersion ? activeVersion.estado : "Borrador"} ·{" "}
            {celdas.length}/{totalHorasEsperadas} horas colocadas
          </span>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 text-center text-xs text-[var(--text-muted)]">
          Cargando horario...
        </div>
      ) : (
        <>
          <KpiPanel
            kpis={activeVersion?.kpis ?? null}
            gap={activeVersion?.gap ?? null}
            solverEstado={activeVersion?.solver_estado ?? null}
            violacionesBlandas={activeVersion?.violaciones_blandas ?? []}
            titulo="Calidad global del horario"
            subtitulo={
              activeVersion
                ? `Versión: ${activeVersion.nombre} · Autoridad: solver CP-SAT`
                : "Autoridad: solver CP-SAT"
            }
          />

          {selectedGrupoId && celdasGrupo.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-white px-4 py-2.5 text-xs">
              <div className="font-semibold text-[var(--text-main)]">
                Resumen del grupo {selectedGrupoId} (solo visual):
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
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

          <HorarioGrid celdas={celdasGrupo} />
        </>
      )}
    </section>
  );
}
