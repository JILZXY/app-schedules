import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  History,
  Play,
} from "../../components/icons";
import { useAppStore } from "../../app/store";
import { Button } from "../../components/ui/Button";
import { BulkDeleteButton } from "../../components/ui/BulkDeleteButton";
import { ConfirmDeleteButton } from "../../components/ui/ConfirmDeleteButton";
import { runTrackedGeneration } from "../../lib/generation";
import { bulkDelete, deleteHorarioVersion, isTauriRuntime, listVersionesHorario } from "../../lib/tauri";
import type { HorarioVersionResumen } from "../../lib/types";

export function GenerarView() {
  const setActiveView = useAppStore((s) => s.setActiveView);
  const setSelectedVersionId = useAppStore((s) => s.setSelectedVersionId);
  const activeGeneration = useAppStore((s) => s.activeGeneration);
  const result = useAppStore((s) => s.lastGenerationResult);
  const error = useAppStore((s) => s.lastGenerationError);
  const [nombreVersion, setNombreVersion] = useState("");
  const [fase1Limit, setFase1Limit] = useState(30);
  const [fase2Limit, setFase2Limit] = useState(180);
  const [pesoBloque1h, setPesoBloque1h] = useState(1000);
  const [pesoBloque3h, setPesoBloque3h] = useState(300);
  const [pesoHueco, setPesoHueco] = useState(100);
  const [pesoBalance, setPesoBalance] = useState(20);

  const [versiones, setVersiones] = useState<HorarioVersionResumen[]>([]);
  const [loadingVersiones, setLoadingVersiones] = useState(true);

  const loadVersiones = useCallback(async () => {
    setLoadingVersiones(true);
    try {
      const list = await listVersionesHorario();
      setVersiones(list);
    } catch {
      // Silencioso en carga inicial si todavía no hay versiones
    } finally {
      setLoadingVersiones(false);
    }
  }, []);

  useEffect(() => {
    void loadVersiones();
  }, [loadVersiones]);

  async function handleGenerar(e: FormEvent) {
    e.preventDefault();
    if (useAppStore.getState().activeGeneration) return;
    try {
      const res = await runTrackedGeneration({
        nombre_version: nombreVersion.trim() || null,
        fase1_time_limit_seconds: fase1Limit,
        time_limit_seconds: fase2Limit,
        pesos: {
          bloque_1h: pesoBloque1h,
          bloque_3h: pesoBloque3h,
          hueco: pesoHueco,
          balance: pesoBalance,
        },
      });
      if (res.version) {
        setSelectedVersionId(res.version.id);
        setNombreVersion("");
        await loadVersiones();
      }
    } catch {
      // The shared generation controller keeps errors visible across navigation.
    }
  }

  const solverOut = result?.solver_output ?? null;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-5 py-4 shadow-xs">
        <div>
          <h1 className="text-lg font-semibold text-[var(--text-main)]">
            Generar horario
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Ajusta las preferencias y genera una versión del horario.
          </p>
        </div>

      </div>

      <form
        data-guide="solver-settings"
        onSubmit={handleGenerar}
        className="grid grid-cols-1 gap-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-xs lg:grid-cols-12"
      >
        <div className="flex flex-col gap-3 lg:col-span-8">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-medium text-[var(--text-main)]">
                Nombre de versión (opcional)
              </span>
              <input
                type="text"
                value={nombreVersion}
                onChange={(e) => setNombreVersion(e.target.value)}
                placeholder="Ej. Borrador inicial"
                className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-medium text-[var(--text-main)]">
                Límite Fase 1 (s, ref. 30–60)
              </span>
              <input
                type="number"
                min={5}
                max={180}
                value={fase1Limit}
                onChange={(e) =>
                  setFase1Limit(Math.max(5, Math.min(180, Number(e.target.value) || 30)))
                }
                className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-medium text-[var(--text-main)]">
                Límite Fase 2 (s, ref. 120–300)
              </span>
              <input
                type="number"
                min={10}
                max={600}
                value={fase2Limit}
                onChange={(e) =>
                  setFase2Limit(Math.max(10, Math.min(600, Number(e.target.value) || 180)))
                }
                className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs"
              />
            </label>
          </div>

          <div data-guide="solver-weights" className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                Peso hora suelta (1 h)
              </span>
              <input
                type="number"
                min={0}
                value={pesoBloque1h}
                onChange={(e) => setPesoBloque1h(Math.max(0, Number(e.target.value) || 0))}
                className="rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] px-3 py-1.5 text-xs"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                Peso bloque 3 h
              </span>
              <input
                type="number"
                min={0}
                value={pesoBloque3h}
                onChange={(e) => setPesoBloque3h(Math.max(0, Number(e.target.value) || 0))}
                className="rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] px-3 py-1.5 text-xs"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                Peso hueco interno
              </span>
              <input
                type="number"
                min={0}
                value={pesoHueco}
                onChange={(e) => setPesoHueco(Math.max(0, Number(e.target.value) || 0))}
                className="rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] px-3 py-1.5 text-xs"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                Peso balance diario
              </span>
              <input
                type="number"
                min={0}
                value={pesoBalance}
                onChange={(e) => setPesoBalance(Math.max(0, Number(e.target.value) || 0))}
                className="rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] px-3 py-1.5 text-xs"
              />
            </label>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] p-4 lg:col-span-4">
          <div className="text-xs text-[var(--text-muted)]">
            Respeta disponibilidad, evita cruces y organiza bloques, tutorías y
            acoples.
          </div>

          <Button data-guide="solver-run" type="submit" variant="primary" disabled={Boolean(activeGeneration) || !isTauriRuntime()}>
            {activeGeneration ? (
              <>
                <Clock className="h-4 w-4 animate-spin" />
                Generando horario...
              </>
            ) : (
              <>
                <Play className="h-4 w-4" />
                Generar horario
              </>
            )}
          </Button>
        </div>
      </form>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {solverOut && solverOut.estado === "INFEASIBLE" && (
        <div className="flex flex-col gap-2 rounded-2xl border border-rose-300 bg-rose-50 p-5 text-xs text-rose-900 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Problema infactible — no se guardó ninguna solución parcial
          </div>
          <p className="text-xs text-rose-800">
            Corrige los siguientes conflictos exactos antes de volver a generar:
          </p>
          <ul className="flex flex-col gap-1.5">
            {solverOut.conflictos.map((c, idx) => (
              <li
                key={idx}
                className="rounded-xl border border-rose-200 bg-white px-3 py-2"
              >
                <span className="font-semibold text-rose-800">[{c.tipo}] </span>
                <span className="font-medium text-[var(--text-main)]">
                  {c.entidad}:{" "}
                </span>
                <span>{c.detalle}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {solverOut &&
        (solverOut.estado === "OPTIMAL" || solverOut.estado === "FEASIBLE") && (
          <div className="flex flex-col gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-xs text-emerald-950 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                Solución generada ({solverOut.estado})
                {result?.version ? ` · ${result.version.nombre}` : ""}
              </div>
              <span className="rounded-full bg-white px-3 py-1 font-mono text-[11px] font-semibold">
                Gap: {(solverOut.gap * 100).toFixed(2)} % ·{" "}
                {solverOut.tiempo_segundos.toFixed(2)} s ·{" "}
                {solverOut.celdas.length} celdas
              </span>
              {result?.version && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    setSelectedVersionId(result.version!.id);
                    setActiveView("horarios");
                  }}
                >
                  Ver en Horarios
                </Button>
              )}
            </div>

            {solverOut.kpis && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                <KpiCard
                  label="% en bloques 2 h"
                  value={`${(solverOut.kpis.pct_bloques_2h * 100).toFixed(1)} %`}
                />
                <KpiCard
                  label="Huecos/grupo"
                  value={solverOut.kpis.huecos_grupo.toFixed(2)}
                />
                <KpiCard
                  label="Huecos/docente"
                  value={solverOut.kpis.huecos_docente.toFixed(2)}
                />
                <KpiCard
                  label="Sueltas evitables"
                  value={String(solverOut.kpis.sueltas_evitables)}
                />
                <KpiCard
                  label="Días vacíos (comp.)"
                  value={String(solverOut.kpis.dias_vacios_grupos_completos)}
                />
                <KpiCard
                  label="Bloques divididos por día"
                  value={String(solverOut.kpis.bloques_divididos_por_dia)}
                />
              </div>
            )}

            {solverOut.violaciones_blandas.length > 0 && (
              <details className="rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5">
                <summary className="cursor-pointer font-semibold text-[var(--text-main)]">
                  Violaciones blandas ({solverOut.violaciones_blandas.length})
                </summary>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] text-[var(--text-muted)]">
                  {solverOut.violaciones_blandas.slice(0, 25).map((v, i) => (
                    <li key={i}>{v.detalle}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}

      <div data-guide="versions" className="flex flex-col gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-main)]">
            <History className="h-4 w-4 text-[var(--navy-primary)]" />
            Versiones guardadas ({versiones.length})
          </div>
        <BulkDeleteButton label="Eliminar todas las versiones" itemLabel="versiones de horario" itemLabelSingular="versión de horario" count={versiones.length} disabled={loadingVersiones || Boolean(activeGeneration)} onConfirm={async () => { await bulkDelete("versiones"); setSelectedVersionId(null); await loadVersiones(); }} />
        </div>

        {loadingVersiones ? (
          <div className="text-xs text-[var(--text-muted)]">
            Cargando historial de versiones...
          </div>
        ) : versiones.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-soft)] bg-[#faf9f6] p-4 text-center text-xs text-[var(--text-muted)]">
            Aún no se ha generado ninguna versión de horario.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[var(--border-soft)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-soft)] bg-[#faf9f6] text-[11px] text-[var(--text-muted)] uppercase">
                  <th className="px-3 py-2">Versión</th>
                  <th className="px-3 py-2">Estado</th>
                  <th className="px-3 py-2">Solver</th>
                  <th className="px-3 py-2 text-right">Gap</th>
                  <th className="px-3 py-2 text-right">% 2 h</th>
                  <th className="px-3 py-2 text-right">Celdas</th>
                  <th className="px-3 py-2">Fecha</th>
                  <th className="px-3 py-2 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="motion-stagger-list">
                {versiones.map((v) => (
                  <tr
                    key={v.id}
                    className="border-b border-[var(--border-soft)] last:border-b-0"
                  >
                    <td className="px-3 py-2 font-semibold text-[var(--text-main)]">
                      {v.nombre}
                    </td>
                    <td className="px-3 py-2">
                      <span className="rounded-full bg-[var(--bg-app)] px-2 py-0.5 text-[11px] font-medium capitalize">
                        {v.estado}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">
                      {v.solver_estado ?? "—"}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {v.gap !== null ? `${(v.gap * 100).toFixed(2)}%` : "—"}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {v.kpis
                        ? `${(v.kpis.pct_bloques_2h * 100).toFixed(1)}%`
                        : "—"}
                    </td>
                    <td className="px-3 py-2 text-right">{v.total_celdas}</td>
                    <td className="px-3 py-2 text-[11px] text-[var(--text-muted)]">
                      {v.creada_en}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <ConfirmDeleteButton
                        targetLabel={`la versión “${v.nombre}”`}
                        buttonLabel={`Eliminar versión ${v.nombre}`}
                        disabled={Boolean(activeGeneration)}
                        onConfirm={async () => {
                          await deleteHorarioVersion(v.id);
                          if (useAppStore.getState().selectedVersionId === v.id) {
                            setSelectedVersionId(null);
                          }
                          await loadVersiones();
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-emerald-200 bg-white p-3">
      <div className="text-[11px] text-[var(--text-muted)]">{label}</div>
      <div className="mt-0.5 text-base font-bold text-[var(--text-main)]">
        {value}
      </div>
    </div>
  );
}
