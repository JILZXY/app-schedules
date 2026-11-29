import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { SolverKpis, SolverViolacionBlanda } from "../lib/types";

interface KpiPanelProps {
  kpis: SolverKpis | null;
  gap: number | null;
  solverEstado?: string | null;
  violacionesBlandas?: SolverViolacionBlanda[];
  titulo?: string;
  subtitulo?: string;
}

export function KpiPanel({
  kpis,
  gap,
  solverEstado,
  violacionesBlandas = [],
  titulo = "KPIs de calidad",
  subtitulo = "Autoridad: solver OR-Tools CP-SAT",
}: KpiPanelProps) {
  if (!kpis) {
    return (
      <div className="rounded-2xl border border-dashed border-[var(--border-soft)] bg-[var(--bg-card)] p-5 text-xs text-[var(--text-muted)] shadow-xs">
        <div className="flex items-center gap-2 font-semibold text-[var(--text-main)]">
          <Info className="h-4 w-4 text-[var(--navy-primary)]" />
          {titulo}
        </div>
        <p className="mt-1.5">
          Todavía no hay una versión generada por el solver. Importa o registra
          tus datos y ejecuta <strong>Generar</strong> para calcular los KPIs de
          calidad.
        </p>
      </div>
    );
  }

  const pct2h = kpis.pct_bloques_2h * 100;
  const pct2hOk = pct2h >= 85;
  const huecosGrupoOk = kpis.huecos_grupo <= 1.0;
  const huecosDocOk = kpis.huecos_docente <= 2.0;
  const sueltasOk = kpis.sueltas_evitables === 0;
  const gapPct = (gap ?? 0) * 100;
  const gapOk = solverEstado === "OPTIMAL" || gapPct < 5;
  const metasCumplidas = pct2hOk && huecosGrupoOk && sueltasOk;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-main)]">
            {titulo}
          </h2>
          <p className="text-[11px] text-[var(--text-muted)]">{subtitulo}</p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${
            metasCumplidas
              ? "bg-emerald-50 text-emerald-700"
              : "bg-amber-50 text-amber-800"
          }`}
        >
          {metasCumplidas ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              Metas principales cumplidas
            </>
          ) : (
            <>
              <AlertTriangle className="h-3.5 w-3.5" />
              Revisar detalle de bloques/huecos
            </>
          )}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        <MetricCard
          label="% en bloques de 2 h"
          value={`${pct2h.toFixed(1)} %`}
          meta="Meta ≥ 85 %"
          ok={pct2hOk}
        />
        <MetricCard
          label="Huecos / grupo-sem"
          value={kpis.huecos_grupo.toFixed(2)}
          meta="Meta ≤ 1.0"
          ok={huecosGrupoOk}
        />
        <MetricCard
          label="Huecos / docente-sem"
          value={kpis.huecos_docente.toFixed(2)}
          meta="Meta ≤ 2.0"
          ok={huecosDocOk}
        />
        <MetricCard
          label="Sueltas evitables"
          value={String(kpis.sueltas_evitables)}
          meta="Meta: 0"
          ok={sueltasOk}
        />
        <MetricCard
          label="Gap de optimalidad"
          value={
            solverEstado === "OPTIMAL"
              ? "0.00 % (Óptimo)"
              : `${gapPct.toFixed(2)} %`
          }
          meta="Meta < 5 %"
          ok={gapOk}
        />
      </div>

      {violacionesBlandas.length > 0 && (
        <details
          open={!metasCumplidas}
          className="rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] px-3.5 py-2.5 text-xs"
        >
          <summary className="cursor-pointer font-semibold text-[var(--text-main)]">
            Informe de desviaciones blandas ({violacionesBlandas.length}) — qué
            encuentros no alcanzan la meta ideal y por qué
          </summary>
          <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto pl-4 text-[11px] text-[var(--text-muted)] list-disc">
            {violacionesBlandas.map((v, idx) => (
              <li key={idx}>{v.detalle}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  meta,
  ok,
}: {
  label: string;
  value: string;
  meta: string;
  ok: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-3 ${
        ok
          ? "border-emerald-200 bg-emerald-50/45"
          : "border-amber-200 bg-amber-50/55"
      }`}
    >
      <div className="text-[11px] text-[var(--text-muted)]">{label}</div>
      <div className="mt-0.5 text-base font-bold text-[var(--text-main)]">
        {value}
      </div>
      <div
        className={`mt-0.5 text-[10px] font-medium ${
          ok ? "text-emerald-700" : "text-amber-800"
        }`}
      >
        {meta}
      </div>
    </div>
  );
}
