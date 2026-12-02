import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  Archive,
  CalendarDays,
  GraduationCap,
  Play,
  Upload,
  Users,
} from "lucide-react";
import { useAppStore } from "../../app/store";
import { KpiPanel } from "../../components/KpiPanel";
import { Button } from "../../components/ui/Button";
import { BulkDeleteButton } from "../../components/ui/BulkDeleteButton";
import {
  listAsignaturas,
  listDocentes,
  listEncuentros,
  listGrupos,
  listVersionesHorario,
  bulkDelete,
  bulkDeleteCount,
} from "../../lib/tauri";
import type { HorarioVersionResumen } from "../../lib/types";

export function InicioView() {
  const setActiveView = useAppStore((s) => s.setActiveView);
  const selectedVersionId = useAppStore((s) => s.selectedVersionId);
  const setSelectedVersionId = useAppStore((s) => s.setSelectedVersionId);
  const archiveNotice = useAppStore((s) => s.archiveNotice);
  const setArchiveNotice = useAppStore((s) => s.setArchiveNotice);

  const [counts, setCounts] = useState({
    grupos: 0,
    asignaturas: 0,
    docentes: 0,
    encuentros: 0,
    horasTotales: 0,
  });
  const [versiones, setVersiones] = useState<HorarioVersionResumen[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalRegistros, setTotalRegistros] = useState(0);

  const loadResumen = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [grps, asigs, docs, encs, vers, total] = await Promise.all([
        listGrupos(),
        listAsignaturas(),
        listDocentes(),
        listEncuentros(),
        listVersionesHorario(),
        bulkDeleteCount("global"),
      ]);
      setTotalRegistros(total);
      setCounts({
        grupos: grps.length,
        asignaturas: asigs.length,
        docentes: docs.length,
        encuentros: encs.length,
        horasTotales: encs.reduce((acc, e) => acc + e.horas_semanales, 0),
      });
      setVersiones(vers);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadResumen();
  }, [loadResumen]);

  const activeVersion =
    versiones.find((v) => v.estado === "publicada") ??
    versiones.find((v) => v.id === selectedVersionId) ??
    versiones[0] ??
    null;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-5 py-4 shadow-xs">
        <div>
          <h1 className="text-lg font-semibold text-[var(--text-main)]">
            Panel de inicio
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Resumen de carga académica, calidad del horario vigente y accesos
            rápidos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => setActiveView("archivos")}>
            <Archive className="h-3.5 w-3.5" />
            Archivar periodo
          </Button>
          <BulkDeleteButton label="Borrar todos los datos" itemLabel="registros del periodo activo" itemLabelSingular="registro del periodo activo" count={totalRegistros} disabled={loading} onConfirm={async () => { await bulkDelete("global"); setSelectedVersionId(null); await loadResumen(); }} />
          <Button variant="secondary" onClick={() => setActiveView("importar")}>
            <Upload className="h-3.5 w-3.5" />
            Importar datos
          </Button>
          <Button variant="primary" onClick={() => setActiveView("generar")}>
            <Play className="h-3.5 w-3.5" />
            Generar horario
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {!loading && archiveNotice && counts.grupos === 0 && counts.asignaturas === 0 && counts.docentes === 0 && counts.encuentros === 0 && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          <span>{archiveNotice} El periodo activo quedó en 0 grupos, 0 asignaturas, 0 docentes y 0 encuentros.</span>
          <button type="button" className="cursor-pointer rounded-lg px-2 py-1 font-medium hover:bg-emerald-100" onClick={() => setArchiveNotice(null)}>Cerrar</button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 text-center text-xs text-[var(--text-muted)]">
          Cargando resumen...
        </div>
      ) : (
        <>
          <KpiPanel
            kpis={activeVersion?.kpis ?? null}
            gap={activeVersion?.gap ?? null}
            solverEstado={activeVersion?.solver_estado ?? null}
            violacionesBlandas={activeVersion?.violaciones_blandas ?? []}
            titulo="KPIs del horario vigente / último borrador"
            subtitulo={
              activeVersion
                ? `${activeVersion.nombre} (${activeVersion.estado}) · Autoridad: solver CP-SAT`
                : "Sin versión generada todavía"
            }
          />

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SummaryCard
              icon={GraduationCap}
              label="Grupos"
              value={counts.grupos}
              onClick={() => setActiveView("grupos")}
            />
            <SummaryCard
              icon={BookOpen}
              label="Asignaturas"
              value={counts.asignaturas}
              onClick={() => setActiveView("asignaturas")}
            />
            <SummaryCard
              icon={Users}
              label="Docentes"
              value={counts.docentes}
              onClick={() => setActiveView("docentes")}
            />
            <SummaryCard
              icon={CalendarDays}
              label="Encuentros"
              value={counts.encuentros}
              extra={`${counts.horasTotales} h/sem`}
              onClick={() => {
                if (activeVersion) setSelectedVersionId(activeVersion.id);
                setActiveView("horarios");
              }}
            />
          </div>
        </>
      )}
    </section>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  extra,
  onClick,
}: {
  icon: typeof GraduationCap;
  label: string;
  value: number;
  extra?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex cursor-pointer flex-col gap-1.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 text-left shadow-xs transition-colors hover:border-[var(--navy-primary)]/40 hover:bg-[#faf9f6]"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[var(--text-muted)]">
          {label}
        </span>
        <Icon className="h-4 w-4 text-[var(--navy-primary)]" />
      </div>
      <div className="text-2xl font-bold text-[var(--text-main)]">{value}</div>
      {extra && (
        <div className="text-[11px] text-[var(--text-muted)]">{extra}</div>
      )}
    </button>
  );
}
