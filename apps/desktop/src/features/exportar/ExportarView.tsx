import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Layers,
  Loader2,
  Table,
  Users,
} from "lucide-react";
import { useAppStore } from "../../app/store";
import {
  exportarHorario,
  listAsignaturas,
  listDocentes,
  listGrupos,
  listVersionesHorario,
  pickExportFile,
} from "../../lib/tauri";
import type {
  Asignatura,
  Docente,
  ExportAgrupacion,
  ExportFormato,
  ExportResult,
  Grupo,
  HorarioVersionResumen,
} from "../../lib/types";

interface AgrupacionOption {
  id: ExportAgrupacion;
  titulo: string;
  descripcion: string;
  icon: typeof GraduationCap;
}

const AGRUPACIONES: AgrupacionOption[] = [
  {
    id: "grupo",
    titulo: "Por grupo",
    descripcion: "Matriz 5 días × 8 horas (08:00–16:00), una página u hoja por grupo.",
    icon: GraduationCap,
  },
  {
    id: "docente",
    titulo: "Por docente",
    descripcion: "Misma asignación reagrupada por docente, una página u hoja cada uno.",
    icon: Users,
  },
  {
    id: "asignatura",
    titulo: "Por asignatura",
    descripcion: "Horarios semanales por materia mostrando grupos y docentes asignados.",
    icon: BookOpen,
  },
  {
    id: "encuentros",
    titulo: "Encuentros (ciclo cerrado)",
    descripcion:
      "Hojas GRUPO_ASIG y disponibilidad en el mismo formato que Importar.",
    icon: Layers,
  },
];

const FORMATOS: Array<{
  id: ExportFormato;
  titulo: string;
  detalle: string;
  icon: typeof FileText;
}> = [
  {
    id: "pdf",
    titulo: "PDF (Matriz 5×8)",
    detalle: "Diseño horizontal legible para imprimir o compartir.",
    icon: FileText,
  },
  {
    id: "xlsx",
    titulo: "Excel (.xlsx)",
    detalle: "Una hoja por entidad o libro completo GRUPO_ASIG.",
    icon: FileSpreadsheet,
  },
  {
    id: "csv",
    titulo: "CSV (UTF-8)",
    detalle: "Tabla plana compatible con hojas de cálculo.",
    icon: Table,
  },
];

function sanitizeFilenamePart(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function ExportarView() {
  const storeVersionId = useAppStore((s) => s.selectedVersionId);

  const [versiones, setVersiones] = useState<HorarioVersionResumen[]>([]);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [docentes, setDocentes] = useState<Docente[]>([]);
  const [asignaturas, setAsignaturas] = useState<Asignatura[]>([]);
  const [loading, setLoading] = useState(true);

  const [agrupacion, setAgrupacion] = useState<ExportAgrupacion>("grupo");
  const [formato, setFormato] = useState<ExportFormato>("pdf");
  const [versionId, setVersionId] = useState<string>("");
  const [entidadId, setEntidadId] = useState<string>("");

  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<ExportResult | null>(null);

  useEffect(() => {
    let active = true;
    async function loadCatalogs() {
      setLoading(true);
      try {
        const [vers, grps, docs, asigs] = await Promise.all([
          listVersionesHorario(),
          listGrupos(),
          listDocentes(),
          listAsignaturas(),
        ]);
        if (!active) return;
        setVersiones(vers);
        setGrupos(grps);
        setDocentes(docs);
        setAsignaturas(asigs);

        const preferred =
          (storeVersionId && vers.find((v) => v.id === storeVersionId)?.id) ||
          vers.find((v) => v.estado === "publicada")?.id ||
          vers[0]?.id ||
          "";
        setVersionId(preferred);
      } catch (err) {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadCatalogs();
    return () => {
      active = false;
    };
  }, [storeVersionId]);

  const entityOptions = useMemo(() => {
    if (agrupacion === "grupo" || agrupacion === "encuentros") {
      return grupos.map((g) => ({
        id: g.id,
        label: `${g.id} (${g.carga_total} h · ${g.num_encuentros} encuentros)`,
      }));
    }
    if (agrupacion === "docente") {
      return docentes.map((d) => ({
        id: d.id,
        label: `${d.nombre} (${d.carga_asignada} h)`,
      }));
    }
    return asignaturas.map((a) => ({
      id: a.id,
      label: a.nombre,
    }));
  }, [agrupacion, grupos, docentes, asignaturas]);

  const selectedVersion = useMemo(
    () => versiones.find((v) => v.id === versionId) ?? null,
    [versiones, versionId],
  );

  const suggestedFileName = useMemo(() => {
    const scope = entidadId ? `-${sanitizeFilenamePart(entidadId)}` : "-todos";
    if (agrupacion === "encuentros") {
      return `encuentros${entidadId ? `-${sanitizeFilenamePart(entidadId)}` : "-completo"}`;
    }
    return `horario-${agrupacion}${scope}`;
  }, [agrupacion, entidadId]);

  function handleSelectAgrupacion(next: ExportAgrupacion) {
    setAgrupacion(next);
    setEntidadId("");
    setLastResult(null);
    setErrorMsg(null);
    if (next === "encuentros" && formato === "pdf") {
      setFormato("xlsx");
    }
  }

  async function handleExport() {
    setErrorMsg(null);
    setLastResult(null);

    if (agrupacion !== "encuentros" && versiones.length === 0) {
      setErrorMsg(
        "No hay versiones de horario generadas todavía. Genera un horario primero o exporta el catálogo de encuentros.",
      );
      return;
    }

    try {
      const ruta = await pickExportFile(suggestedFileName, formato);
      if (!ruta) {
        return;
      }

      setExporting(true);
      const res = await exportarHorario({
        version_id: agrupacion === "encuentros" ? null : versionId || null,
        agrupacion,
        formato,
        ruta,
        entidad_id: entidadId || null,
      });
      setLastResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Exportar horarios y datos
          </h1>
          <p className="text-sm text-slate-600">
            Genera archivos locales en PDF, Excel (.xlsx) o CSV por grupo, docente, asignatura o ciclo cerrado de encuentros.
          </p>
        </div>
      </header>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {lastResult && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <div className="space-y-1">
            <p className="font-semibold">{lastResult.mensaje}</p>
            <p className="break-all text-xs text-emerald-800">
              Archivo guardado en: <span className="font-mono">{lastResult.ruta}</span>
            </p>
          </div>
        </div>
      )}

      {/* Paso 1: Agrupación */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
          1. Qué deseas exportar
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {AGRUPACIONES.map((opt) => {
            const Icon = opt.icon;
            const active = agrupacion === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectAgrupacion(opt.id)}
                className={`flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors ${
                  active
                    ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <div
                  className={`rounded-lg p-2 ${
                    active
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-semibold text-slate-900">{opt.titulo}</div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {opt.descripcion}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Paso 2: Versión y alcance */}
      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            2. Versión y filtro
          </h2>

          <div className="space-y-1.5">
            <label
              htmlFor="export-version"
              className="block text-sm font-medium text-slate-700"
            >
              Versión del horario
            </label>
            <select
              id="export-version"
              disabled={loading || agrupacion === "encuentros" || versiones.length === 0}
              value={versionId}
              onChange={(e) => setVersionId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
            >
              {agrupacion === "encuentros" ? (
                <option value="">No aplica (catálogo actual de encuentros)</option>
              ) : versiones.length === 0 ? (
                <option value="">Sin versiones generadas</option>
              ) : (
                versiones.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.nombre} — {v.estado} ({v.total_celdas} h)
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="export-entity"
              className="block text-sm font-medium text-slate-700"
            >
              Alcance ({agrupacion === "grupo" || agrupacion === "encuentros" ? "grupo" : agrupacion})
            </label>
            <select
              id="export-entity"
              disabled={loading}
              value={entidadId}
              onChange={(e) => setEntidadId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100"
            >
              <option value="">
                Todos ({entityOptions.length})
              </option>
              {entityOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Paso 3: Formato */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            3. Formato de salida
          </h2>
          <div className="space-y-2.5">
            {FORMATOS.map((fmt) => {
              const Icon = fmt.icon;
              const active = formato === fmt.id;
              return (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => {
                    setFormato(fmt.id);
                    setLastResult(null);
                  }}
                  className={`flex w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 shrink-0 ${
                      active ? "text-blue-600" : "text-slate-500"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-slate-900">
                      {fmt.titulo}
                    </div>
                    <div className="text-xs text-slate-600">{fmt.detalle}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Resumen y acción */}
      <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1 text-sm text-slate-700">
          <div className="font-semibold text-slate-900">
            Archivo sugerido:{" "}
            <span className="font-mono text-blue-700">
              {suggestedFileName}.{formato}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            {agrupacion === "encuentros"
              ? "Incluye GRUPO_ASIG y hoja de disponibilidad para reimportación sin pérdida de datos."
              : `Matriz Lun–Vie 08:00–16:00 · ${selectedVersion ? `Versión "${selectedVersion.nombre}"` : "Sin versión seleccionada"} · 1 página/hoja por elemento.`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleExport()}
          disabled={exporting || loading}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {exporting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Exportando...
            </>
          ) : (
            <>
              <Download className="h-4 w-4" />
              Exportar {formato.toUpperCase()}
            </>
          )}
        </button>
      </section>
    </div>
  );
}
