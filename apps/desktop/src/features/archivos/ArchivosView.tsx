import { useCallback, useEffect, useState } from "react";
import { Archive, ArrowDownToLine, CalendarDays, Eye, RotateCcw } from "lucide-react";
import { useAppStore } from "../../app/store";
import { Button } from "../../components/ui/Button";
import { KpiPanel } from "../../components/KpiPanel";
import { Modal } from "../../components/ui/Modal";
import { DIAS, HORAS } from "../../lib/format";
import {
  archivarCuatrimestre,
  bulkDeleteCount,
  exportarArchivo,
  getArchivoDetalle,
  limpiarActivoArchivado,
  listArchivos,
  listEncuentros,
  listGrupos,
  pickExportFile,
  restaurarArchivo,
} from "../../lib/tauri";
import type { ArchivoDetalle, ArchivoResumen, ExportFormato } from "../../lib/types";

const FORMATOS: ExportFormato[] = ["pdf", "xlsx", "csv"];

function formatDate(raw: string): string {
  const date = new Date(`${raw.replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime())
    ? raw
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function ArchivosView() {
  const setActiveView = useAppStore((state) => state.setActiveView);
  const setSelectedVersionId = useAppStore((state) => state.setSelectedVersionId);
  const setArchiveNotice = useAppStore((state) => state.setArchiveNotice);
  const [archives, setArchives] = useState<ArchivoResumen[]>([]);
  const [activeCount, setActiveCount] = useState(0);
  const [activeSummary, setActiveSummary] = useState({ grupos: 0, encuentros: 0, horas: 0 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ArchivoDetalle | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [quarter, setQuarter] = useState("1");
  const [archiveDialog, setArchiveDialog] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [cleanupArchive, setCleanupArchive] = useState<ArchivoResumen | null>(null);
  const [confirmCleanup, setConfirmCleanup] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<ArchivoResumen | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [format, setFormat] = useState<ExportFormato>("pdf");
  const [exporting, setExporting] = useState(false);

  const periodName = `${year}-${quarter}`;

  const loadArchives = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [items, total, groups, meetings] = await Promise.all([
        listArchivos(),
        bulkDeleteCount("global"),
        listGrupos(),
        listEncuentros(),
      ]);
      setArchives(items);
      setActiveCount(total);
      setActiveSummary({
        grupos: groups.length,
        encuentros: meetings.length,
        horas: meetings.reduce((sum, meeting) => sum + meeting.horas_semanales, 0),
      });
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadArchives();
  }, [loadArchives]);

  async function openArchive(id: string) {
    setSelectedId(id);
    setDetail(null);
    setError(null);
    try {
      setDetail(await getArchivoDetalle(id));
    } catch (err) {
      setError(String(err));
    }
  }

  async function handleArchive() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await archivarCuatrimestre(periodName);
      setArchives((current) => [saved, ...current]);
      setArchiveDialog(false);
      setConfirmArchive(false);
      setCleanupArchive(saved);
      setConfirmCleanup(false);
      setNotice(`${saved.id} se guardó en Archivos. Confirma el segundo paso para limpiar los datos activos.`);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCleanup() {
    if (!cleanupArchive) return;
    setBusy(true);
    setError(null);
    try {
      await limpiarActivoArchivado(cleanupArchive.id);
      setCleanupArchive(null);
      setConfirmCleanup(false);
      setSelectedVersionId(null);
      setArchiveNotice(`Se archivó correctamente el cuatrimestre ${cleanupArchive.id}.`);
      await loadArchives();
      setActiveView("inicio");
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore() {
    if (!restoreTarget) return;
    setBusy(true);
    setError(null);
    try {
      const draft = await restaurarArchivo(restoreTarget.id);
      setSelectedVersionId(draft.id);
      setNotice(`Se restauró ${restoreTarget.id} como el borrador “${draft.nombre}”. El archivo original sigue guardado.`);
      setRestoreTarget(null);
      setConfirmRestore(false);
      await loadArchives();
      setActiveView("horarios");
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleExport() {
    if (!detail?.horario) return;
    setExporting(true);
    setError(null);
    try {
      const filename = `horario-${detail.archivo.id}`;
      const ruta = await pickExportFile(filename, format);
      if (!ruta) return;
      const result = await exportarArchivo(detail.archivo.id, {
        version_id: detail.horario.version.id,
        agrupacion: "grupo",
        formato: format,
        ruta,
        entidad_id: null,
      });
      setNotice(`Exportación guardada en ${result.ruta}.`);
    } catch (err) {
      setError(String(err));
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="mx-auto flex max-w-6xl flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-5 py-4 shadow-xs">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold text-[var(--text-main)]">
            <Archive className="h-5 w-5 text-[var(--navy-primary)]" />
            Archivos
          </h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Historial local de cuatrimestres. Cada año escolar se organiza en tres cuatrimestres.
          </p>
        </div>
        <Button variant="primary" onClick={() => { setArchiveDialog(true); setConfirmArchive(false); }} disabled={loading || activeCount === 0}>
          <Archive className="h-3.5 w-3.5" />
          Archivar periodo y limpiar
        </Button>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{notice}</div>}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <div className="flex flex-col gap-3 xl:col-span-2">
          {loading ? (
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 text-center text-xs text-[var(--text-muted)]">Cargando archivos...</div>
          ) : archives.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-soft)] bg-[var(--bg-card)] p-6 text-center text-xs text-[var(--text-muted)]">
              <p className="font-semibold text-[var(--text-main)]">Todavía no hay cuatrimestres archivados.</p>
              <p className="mt-1">Archiva el periodo activo para guardar una copia local de sus datos y horarios.</p>
            </div>
          ) : (
            archives.map((archive) => (
              <article key={archive.id} className={`rounded-2xl border bg-[var(--bg-card)] p-4 shadow-xs ${selectedId === archive.id ? "border-[var(--navy-primary)]" : "border-[var(--border-soft)]"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--text-main)]">{archive.id}</h2>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">Archivado {formatDate(archive.fecha_archivo)}</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => void openArchive(archive.id)}>
                    <Eye className="h-3.5 w-3.5" />
                    Abrir
                  </Button>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                  <Summary label="Grupos" value={archive.grupos} />
                  <Summary label="Encuentros" value={archive.encuentros} />
                  <Summary label="Horas" value={`${archive.horas} h`} />
                </dl>
                <div className="mt-3 border-t border-[var(--border-soft)] pt-3 text-xs">
                  <p className="font-medium text-[var(--text-main)]">Versión publicada</p>
                  {archive.version_publicada ? (
                    <>
                      <p className="mt-0.5 text-[var(--text-muted)]">{archive.version_publicada.nombre} · {archive.version_publicada.solver_estado ?? "sin estado de solver"}</p>
                      <ArchivedKpis version={archive.version_publicada} />
                    </>
                  ) : <p className="mt-0.5 text-[var(--text-muted)]">No había una versión publicada al archivar.</p>}
                </div>
                <Button size="sm" variant="secondary" className="mt-3 w-full" onClick={() => { setRestoreTarget(archive); setConfirmRestore(false); }} disabled={activeCount > 0 || busy} title={activeCount > 0 ? "Primero archiva y limpia el periodo activo." : "Restaurar el archivo como un borrador nuevo."}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restaurar como borrador
                </Button>
              </article>
            ))
          )}
        </div>

        <div className="min-w-0 xl:col-span-3">
          {detail?.horario ? (
            <div className="flex flex-col gap-3">
              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--text-main)]">{detail.archivo.id} · {detail.horario.version.nombre}</h2>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">Vista de solo lectura · {detail.horario.version.estado} · {detail.horario.version.solver_estado ?? "sin estado de solver"}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select aria-label="Formato de exportación" value={format} onChange={(event) => setFormat(event.target.value as ExportFormato)} className="rounded-lg border border-[var(--border-soft)] bg-white px-2.5 py-2 text-xs">
                      {FORMATOS.map((item) => <option key={item} value={item}>{item.toUpperCase()}</option>)}
                    </select>
                    <Button variant="secondary" onClick={() => void handleExport()} disabled={exporting}>
                      <ArrowDownToLine className="h-3.5 w-3.5" />
                      {exporting ? "Exportando..." : "Exportar horario"}
                    </Button>
                  </div>
                </div>
              </div>

              <KpiPanel
                kpis={detail.horario.version.kpis}
                gap={detail.horario.version.gap}
                solverEstado={detail.horario.version.solver_estado}
                violacionesBlandas={detail.horario.version.violaciones_blandas}
                titulo="Indicadores del archivo"
                subtitulo={`Versión ${detail.horario.version.estado} · archivada ${formatDate(detail.archivo.fecha_archivo)}`}
              />
              <ReadOnlySchedule detail={detail} />
            </div>
          ) : selectedId ? (
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 text-center text-xs text-[var(--text-muted)]">
              {detail ? "Este archivo no contenía versiones de horario." : "Abriendo archivo..."}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[var(--border-soft)] bg-[var(--bg-card)] p-8 text-center text-xs text-[var(--text-muted)]">
              <CalendarDays className="mx-auto mb-2 h-5 w-5 text-[var(--navy-primary)]" />
              Selecciona un cuatrimestre para consultar su horario y KPIs.
            </div>
          )}
        </div>
      </div>

      <Modal open={archiveDialog} title="Archivar cuatrimestre" subtitle="Se guardará una copia local completa antes de ofrecer la limpieza." onClose={() => !busy && setArchiveDialog(false)}>
        <div className="flex flex-col gap-4 text-xs">
          <div className="grid grid-cols-3 gap-3 rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] p-3">
            <Summary label="Grupos" value={activeSummary.grupos} />
            <Summary label="Encuentros" value={activeSummary.encuentros} />
            <Summary label="Horas semanales" value={`${activeSummary.horas} h`} />
          </div>
          <label className="flex flex-col gap-1 font-medium text-[var(--text-main)]">
            Nombre del cuatrimestre (AAAA-C)
            <div className="flex gap-2">
              <input aria-label="Año escolar" inputMode="numeric" maxLength={4} value={year} onChange={(event) => setYear(event.target.value.replace(/\D/g, "").slice(0, 4))} className="w-28 rounded-lg border border-[var(--border-soft)] bg-white px-3 py-2" />
              <span className="self-center text-[var(--text-muted)]">-</span>
              <select aria-label="Número de cuatrimestre" value={quarter} onChange={(event) => setQuarter(event.target.value)} className="rounded-lg border border-[var(--border-soft)] bg-white px-3 py-2">
                <option value="1">1</option><option value="2">2</option><option value="3">3</option>
              </select>
              <span className="self-center font-semibold text-[var(--text-main)]">{periodName}</span>
            </div>
          </label>
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[var(--border-soft)] p-3 text-[var(--text-main)]">
            <input type="checkbox" checked={confirmArchive} onChange={(event) => setConfirmArchive(event.target.checked)} />
            <span>Confirmo guardar una copia de los datos y horarios del periodo activo.</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setArchiveDialog(false)} disabled={busy}>Cancelar</Button>
            <Button variant="primary" onClick={() => void handleArchive()} disabled={!confirmArchive || year.length !== 4 || busy || activeCount === 0}>
              {busy ? "Guardando..." : `Guardar ${periodName} en Archivos`}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(cleanupArchive)} title="Segundo paso: limpiar periodo activo" subtitle="La copia ya está guardada y verificada en Archivos." onClose={() => !busy && setCleanupArchive(null)}>
        {cleanupArchive && <div className="flex flex-col gap-4 text-xs">
          <p>Se archivó <strong>{cleanupArchive.id}</strong> con {cleanupArchive.grupos} grupos, {cleanupArchive.encuentros} encuentros y {cleanupArchive.horas} horas semanales. El siguiente paso elimina {activeCount} registros activos; el archivo local se conserva.</p>
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800">
            <input type="checkbox" checked={confirmCleanup} onChange={(event) => setConfirmCleanup(event.target.checked)} />
            <span>Confirmo limpiar los datos activos después de verificar el archivo.</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCleanupArchive(null)} disabled={busy}>Dejar datos activos</Button>
            <Button variant="danger" onClick={() => void handleCleanup()} disabled={!confirmCleanup || busy}>
              {busy ? "Limpiando..." : "Confirmar limpieza"}
            </Button>
          </div>
        </div>}
      </Modal>

      <Modal open={Boolean(restoreTarget)} title="Restaurar cuatrimestre" subtitle="Se copiarán los datos al periodo activo y se creará un borrador nuevo." onClose={() => !busy && setRestoreTarget(null)}>
        {restoreTarget && <div className="flex flex-col gap-4 text-xs">
          <p>Vas a restaurar <strong>{restoreTarget.id}</strong> con {restoreTarget.grupos} grupos y {restoreTarget.encuentros} encuentros. El periodo activo debe estar vacío. El archivo original no se modifica.</p>
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[var(--border-soft)] p-3">
            <input type="checkbox" checked={confirmRestore} onChange={(event) => setConfirmRestore(event.target.checked)} />
            <span>Confirmo copiar los datos al periodo activo y crear un borrador.</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRestoreTarget(null)} disabled={busy}>Cancelar</Button>
            <Button variant="primary" onClick={() => void handleRestore()} disabled={!confirmRestore || busy || activeCount > 0}>
              {busy ? "Restaurando..." : "Restaurar como borrador"}
            </Button>
          </div>
        </div>}
      </Modal>
    </section>
  );
}

function Summary({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-lg bg-white px-2.5 py-2">
    <dt className="text-[var(--text-muted)]">{label}</dt>
    <dd className="mt-0.5 font-semibold text-[var(--text-main)]">{value}</dd>
  </div>;
}

function ArchivedKpis({ version }: { version: NonNullable<ArchivoResumen["version_publicada"]> }) {
  if (!version.kpis) return <p className="mt-1 text-[11px] text-[var(--text-muted)]">Sin KPIs calculados.</p>;
  return <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[var(--text-muted)]">
    <span>Bloques 2 h: {(version.kpis.pct_bloques_2h * 100).toFixed(1)} %</span>
    <span>Huecos/grupo: {version.kpis.huecos_grupo.toFixed(2)}</span>
    <span>Huecos/docente: {version.kpis.huecos_docente.toFixed(2)}</span>
    <span>Gap: {version.gap !== null ? `${(version.gap * 100).toFixed(2)} %` : "—"}</span>
  </div>;
}

function ReadOnlySchedule({ detail }: { detail: ArchivoDetalle }) {
  const context = detail.horario;
  if (!context) return null;
  const cellsBySlot = new Map<string, typeof context.celdas>();
  for (const cell of context.celdas) {
    const key = `${cell.dia}-${cell.hora}`;
    cellsBySlot.set(key, [...(cellsBySlot.get(key) ?? []), cell]);
  }
  return <section className="overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-xs">
    <div className="border-b border-[var(--border-soft)] px-4 py-3">
      <h2 className="text-sm font-semibold text-[var(--text-main)]">Horario archivado</h2>
      <p className="text-[11px] text-[var(--text-muted)]">Solo lectura. Las clases se muestran con su grupo, asignatura y docente.</p>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse text-left text-[11px]">
        <thead><tr className="bg-[#faf9f6] text-[var(--text-muted)]">
          <th className="px-3 py-2">Hora</th>
          {DIAS.map((day) => <th key={day.dia} className="border-l border-[var(--border-soft)] px-2 py-2 text-center">{day.nombre}</th>)}
        </tr></thead>
        <tbody>{HORAS.map((hour) => <tr key={hour.hora} className="border-t border-[var(--border-soft)]">
          <th className="whitespace-nowrap bg-[#faf9f6] px-3 py-2 font-medium text-[var(--text-main)]">{hour.rango}</th>
          {DIAS.map((day) => {
            const cellList = cellsBySlot.get(`${day.dia}-${hour.hora}`) ?? [];
            return <td key={day.dia} className="h-16 min-w-32 border-l border-[var(--border-soft)] p-1 align-top">
              <div className="flex h-full flex-col gap-1">
                {cellList.map((cell, index) => <div key={`${cell.encuentro_id}-${index}`} className="rounded-md border border-black/5 px-1.5 py-1 text-[10px] leading-tight text-[var(--text-main)]" style={{ backgroundColor: cell.asignatura_color }}>
                  <div className="font-semibold">{cell.asignatura_nombre}</div>
                  <div>{cell.grupo_id}</div>
                  <div>{cell.docente_nombre}</div>
                </div>)}
              </div>
            </td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
