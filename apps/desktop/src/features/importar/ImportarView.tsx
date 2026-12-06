import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderOpen,
  RefreshCw,
  Upload,
} from "../../components/icons";
import { Button } from "../../components/ui/Button";
import { useAppStore } from "../../app/store";
import {
  ejecutarImportacion,
  generarPlantillaImportacion,
  isTauriRuntime,
  pickImportFile,
  pickSaveTemplateFile,
  previewImportacion,
  subscribeFileDrop,
} from "../../lib/tauri";
import type {
  ImportExecuteReport,
  ImportHojaPreview,
  ImportPreviewResult,
  ImportTipo,
} from "../../lib/types";

const TIPOS_CARGA: ReadonlyArray<{
  id: ImportTipo;
  label: string;
  desc: string;
}> = [
  {
    id: "completo",
    label: "Completo (.xlsx)",
    desc: "Detecta GRUPO_ASIG y la hoja de disponibilidad en un solo libro",
  },
  {
    id: "encuentros",
    label: "Encuentros",
    desc: "PE, PERIODO, GRUPO, ASIGNATURA, NOMBRE COMPLETO, # HS, CONTRATO",
  },
  {
    id: "docentes_disponibilidad",
    label: "Docentes + disponibilidad",
    desc: "Apellidos, Nombre, Correo, DISPONIBILIDAD [Lunes..Viernes], Comentarios",
  },
  {
    id: "grupos",
    label: "Grupos",
    desc: "Catálogo de grupos: PE, PERIODO, GRUPO",
  },
  {
    id: "asignaturas",
    label: "Asignaturas",
    desc: "Catálogo de asignaturas: NOMBRE, PERIODOS, COLOR",
  },
  {
    id: "docentes",
    label: "Docentes (solo ficha)",
    desc: "Catálogo de docentes: NOMBRE, CONTRATO, CORREO, COLOR, COMENTARIOS",
  },
];

export function ImportarView() {
  const setMotionPause = useAppStore((s) => s.setMotionPause);
  const [tipo, setTipo] = useState<ImportTipo>("completo");
  const [ruta, setRuta] = useState<string>("");
  const [hojaUnica, setHojaUnica] = useState<string>("");
  const [hojaEncuentros, setHojaEncuentros] = useState<string>("");
  const [hojaDisponibilidad, setHojaDisponibilidad] = useState<string>("");
  const [mapeos, setMapeos] = useState<
    Record<string, Record<string, string | null>>
  >({});

  const [dragging, setDragging] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [report, setReport] = useState<ImportExecuteReport | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runPreview(
    targetPath: string,
    targetTipo: ImportTipo,
    opts?: {
      hoja?: string;
      hojaEnc?: string;
      hojaDisp?: string;
      customMapeos?: Record<string, Record<string, string | null>>;
    },
  ) {
    if (!targetPath.trim()) return;
    setLoadingPreview(true);
    setError(null);
    setReport(null);
    setNotice(null);
    try {
      const res = await previewImportacion({
        ruta: targetPath.trim(),
        tipo: targetTipo,
        hoja: opts?.hoja || null,
        hoja_encuentros: opts?.hojaEnc || null,
        hoja_disponibilidad: opts?.hojaDisp || null,
        mapeos: opts?.customMapeos ?? null,
      });
      setPreview(res);

      // Sincronizar mapeos propuestos y hojas detectadas para edición del usuario
      const nextMapeos: Record<string, Record<string, string | null>> = {};
      for (const hp of res.hojas_preview) {
        nextMapeos[hp.hoja] = { ...hp.mapeo };
      }
      setMapeos(nextMapeos);

      if (targetTipo === "completo") {
        const encPreview = res.hojas_preview.find(
          (h) => h.tipo_hoja === "encuentros",
        );
        const dispPreview = res.hojas_preview.find(
          (h) => h.tipo_hoja === "docentes_disponibilidad",
        );
        setHojaEncuentros(encPreview?.hoja ?? "");
        setHojaDisponibilidad(dispPreview?.hoja ?? "");
      } else {
        setHojaUnica(res.hojas_preview[0]?.hoja ?? "");
      }
    } catch (err) {
      setError(String(err));
      setPreview(null);
    } finally {
      setLoadingPreview(false);
    }
  }

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    subscribeFileDrop(
      (paths) => {
        const chosen = paths[0];
        if (!chosen) return;
        setRuta(chosen);
        setMapeos({});
        setHojaUnica("");
        setHojaEncuentros("");
        setHojaDisponibilidad("");
        void runPreview(chosen, tipo);
      },
      (hovering) => setDragging(hovering),
    )
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      unlisten?.();
    };
  }, [tipo]);

  async function handleChooseFile() {
    setError(null);
    try {
      const picked = await pickImportFile();
      if (!picked) return;
      setRuta(picked);
      setMapeos({});
      setHojaUnica("");
      setHojaEncuentros("");
      setHojaDisponibilidad("");
      await runPreview(picked, tipo);
    } catch (err) {
      setError(String(err));
    }
  }

  async function handleDownloadTemplate(formato: "xlsx" | "csv") {
    setError(null);
    setNotice(null);
    try {
      const defaultName = `plantilla_${tipo}.${formato}`;
      const dest = await pickSaveTemplateFile(defaultName, formato);
      if (!dest) return;
      const saved = await generarPlantillaImportacion(tipo, formato, dest);
      setNotice(`Plantilla ${formato.toUpperCase()} guardada en: ${saved}`);
    } catch (err) {
      setError(String(err));
    }
  }

  function handleChangeMapeo(
    hoja: string,
    campo: string,
    colArchivo: string | null,
  ) {
    setMapeos((prev) => ({
      ...prev,
      [hoja]: {
        ...(prev[hoja] ?? {}),
        [campo]: colArchivo || null,
      },
    }));
  }

  async function handleImport() {
    if (!preview || preview.tiene_errores_bloqueantes || !ruta) return;
    setMotionPause("importacion", true);
    setImporting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await ejecutarImportacion({
        ruta,
        tipo,
        hoja: tipo === "completo" ? null : hojaUnica || null,
        hoja_encuentros: tipo === "completo" ? hojaEncuentros || null : null,
        hoja_disponibilidad:
          tipo === "completo" ? hojaDisponibilidad || null : null,
        mapeos,
      });
      setReport(res);
    } catch (err) {
      setError(String(err));
    } finally {
      setImporting(false);
      setMotionPause("importacion", false);
    }
  }

  function handleTipoChange(nextTipo: ImportTipo) {
    setTipo(nextTipo);
    setMapeos({});
    setHojaUnica("");
    setHojaEncuentros("");
    setHojaDisponibilidad("");
    setReport(null);
    if (ruta) {
      void runPreview(ruta, nextTipo);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-5 py-4 shadow-xs">
        <div>
          <h1 className="text-lg font-semibold text-[var(--text-main)]">
            Importar datos (.xlsx / .csv)
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Carga CSV o XLSX y revisa los datos antes de guardarlos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void handleDownloadTemplate("xlsx")}
            disabled={!isTauriRuntime()}
          >
            <Download className="h-3.5 w-3.5" />
            Plantilla .xlsx
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void handleDownloadTemplate("csv")}
            disabled={!isTauriRuntime()}
          >
            <Download className="h-3.5 w-3.5" />
            Plantilla .csv
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 shadow-xs lg:col-span-5">
          <div className="text-xs font-semibold text-[var(--text-main)]">
            1. Tipo de carga
          </div>
          <div data-guide="import-type" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {TIPOS_CARGA.map((item) => {
              const active = tipo === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleTipoChange(item.id)}
                  className={`cursor-pointer rounded-xl border p-2.5 text-left transition-colors ${
                    active
                      ? "border-[var(--navy-primary)] bg-[#f4f7fb]"
                      : "border-[var(--border-soft)] bg-white hover:bg-[#faf9f6]"
                  }`}
                >
                  <div className="text-xs font-semibold text-[var(--text-main)]">
                    {item.label}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {item.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 shadow-xs lg:col-span-7">
          <div className="text-xs font-semibold text-[var(--text-main)]">
            2. Selecciona o arrastra tu archivo (.xlsx o .csv)
          </div>

          <div
            className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
              dragging
                ? "border-[var(--navy-primary)] bg-[#eff4fb]"
                : "border-[var(--border-soft)] bg-[#faf9f6]"
            }`}
          >
            <FileSpreadsheet className="h-8 w-8 text-[var(--navy-primary)]" />
            <div className="text-xs font-medium text-[var(--text-main)]">
              Arrastra aquí tu archivo Excel (.xlsx) o CSV
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Los archivos .xls antiguos deben guardarse primero como .xlsx o
              .csv. Nada se guarda hasta pulsar &ldquo;Importar&rdquo;.
            </p>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
              <Button data-guide="import-file" variant="primary" disabled={!isTauriRuntime()} onClick={() => void handleChooseFile()}>
                <FolderOpen className="h-3.5 w-3.5" />
                Elegir archivo
              </Button>
              {ruta && (
                <Button
                  variant="secondary"
                  disabled={loadingPreview}
                  onClick={() =>
                    void runPreview(ruta, tipo, {
                      hoja: hojaUnica,
                      hojaEnc: hojaEncuentros,
                      hojaDisp: hojaDisponibilidad,
                      customMapeos: mapeos,
                    })
                  }
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Recalcular vista previa
                </Button>
              )}
            </div>
          </div>

          {ruta && (
            <div className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2 text-xs">
              <span className="font-semibold text-[var(--text-main)]">
                Archivo:{" "}
              </span>
              <span className="font-mono text-[11px] break-all text-[var(--text-muted)]">
                {ruta}
              </span>
            </div>
          )}
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loadingPreview && (
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-6 text-center text-xs text-[var(--text-muted)]">
          Analizando archivo y validando filas...
        </div>
      )}

      {preview && !loadingPreview && (
        <div data-guide="import-preview" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-5 py-4 shadow-xs">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="rounded-full bg-[#faf9f6] px-3 py-1 font-medium text-[var(--text-main)]">
                Formato: {preview.formato.toUpperCase()}
              </span>
              {preview.codificacion && (
                <span className="rounded-full bg-[#faf9f6] px-3 py-1 font-medium text-[var(--text-muted)]">
                  Codificación: {preview.codificacion} · Separador:{" "}
                  <code>{preview.separador}</code>
                </span>
              )}
              <span className="rounded-full bg-[var(--bg-app)] px-3 py-1 font-semibold text-[var(--text-main)]">
                {preview.resumen_entidades.encuentros} encuentros ·{" "}
                {preview.resumen_entidades.grupos} grupos ·{" "}
                {preview.resumen_entidades.asignaturas} asignaturas ·{" "}
                {preview.resumen_entidades.docentes} docentes
              </span>
            </div>

            <Button
              variant="primary"
              disabled={preview.tiene_errores_bloqueantes || importing}
              onClick={() => void handleImport()}
            >
              <Upload className="h-3.5 w-3.5" />
              {importing ? "Importando..." : "Importar"}
            </Button>
          </div>

          {preview.hojas_disponibles.length > 1 && (
            <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-4 text-xs shadow-xs">
              {tipo === "completo" ? (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-[var(--text-main)]">
                      Hoja de encuentros
                    </span>
                    <select
                      value={hojaEncuentros}
                      onChange={(e) => setHojaEncuentros(e.target.value)}
                      className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-1.5"
                    >
                      {preview.hojas_disponibles.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-[var(--text-main)]">
                      Hoja de disponibilidad (opcional)
                    </span>
                    <select
                      value={hojaDisponibilidad}
                      onChange={(e) => setHojaDisponibilidad(e.target.value)}
                      className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-1.5"
                    >
                      <option value="">(Ninguna)</option>
                      {preview.hojas_disponibles.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              ) : (
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-[var(--text-main)]">
                    Hoja a importar
                  </span>
                  <select
                    value={hojaUnica}
                    onChange={(e) => setHojaUnica(e.target.value)}
                    className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-1.5"
                  >
                    {preview.hojas_disponibles.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  void runPreview(ruta, tipo, {
                    hoja: hojaUnica,
                    hojaEnc: hojaEncuentros,
                    hojaDisp: hojaDisponibilidad,
                    customMapeos: {},
                  })
                }
              >
                Aplicar hojas
              </Button>
            </div>
          )}

          {preview.errores_bloqueantes.length > 0 && (
            <div className="flex flex-col gap-1.5 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-800">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4" />
                Errores bloqueantes (corrige el archivo o el mapeo antes de
                importar)
              </div>
              <ul className="list-disc pl-5">
                {preview.errores_bloqueantes.map((msg, i) => (
                  <li key={i}>{msg}</li>
                ))}
              </ul>
            </div>
          )}

          {preview.advertencias.length > 0 && (
            <div className="flex flex-col gap-1.5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
              <div className="font-semibold">Advertencias</div>
              <ul className="list-disc pl-5">
                {preview.advertencias.map((msg, i) => (
                  <li key={i}>{msg}</li>
                ))}
              </ul>
            </div>
          )}

          {preview.hojas_preview.map((hp) => (
            <HojaPreviewCard
              key={`${hp.tipo_hoja}-${hp.hoja}`}
              hojaPreview={hp}
              currentMapping={mapeos[hp.hoja] ?? hp.mapeo}
              onChangeMapping={(campo, col) =>
                handleChangeMapeo(hp.hoja, campo, col)
              }
              onReapply={() =>
                void runPreview(ruta, tipo, {
                  hoja: hojaUnica,
                  hojaEnc: hojaEncuentros,
                  hojaDisp: hojaDisponibilidad,
                  customMapeos: mapeos,
                })
              }
            />
          ))}
        </div>
      )}

      {report && (
        <div className="flex flex-col gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-xs text-emerald-900 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <CheckCircle2 className="h-4 w-4" />
            Importación completada sin duplicados
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatBox label="Grupos" stats={report.grupos} />
            <StatBox label="Asignaturas" stats={report.asignaturas} />
            <StatBox label="Docentes" stats={report.docentes} />
            <StatBox label="Encuentros" stats={report.encuentros} />
          </div>
          <div>
            Disponibilidades docentes actualizadas:{" "}
            <strong>{report.disponibilidades_actualizadas}</strong>
          </div>
          {report.docentes_pendientes.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">
              <strong>
                Docentes creados sin disponibilidad (pendientes, 0/40 slots):
              </strong>{" "}
              {report.docentes_pendientes.join(", ")}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function HojaPreviewCard({
  hojaPreview,
  currentMapping,
  onChangeMapping,
  onReapply,
}: {
  hojaPreview: ImportHojaPreview;
  currentMapping: Record<string, string | null>;
  onChangeMapping: (campo: string, col: string | null) => void;
  onReapply: () => void;
}) {
  const allFields = [
    ...hojaPreview.campos_requeridos,
    ...hojaPreview.campos_opcionales,
  ];
  const sampleCols =
    hojaPreview.muestra.length > 0 ? Object.keys(hojaPreview.muestra[0]) : [];

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-main)]">
            Hoja: {hojaPreview.hoja} ({hojaPreview.tipo_hoja})
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Filas leídas: <strong>{hojaPreview.filas_leidas}</strong> · Válidas:{" "}
            <strong className="text-emerald-700">
              {hojaPreview.filas_validas}
            </strong>{" "}
            · Con error:{" "}
            <strong
              className={
                hojaPreview.errores.length > 0 ? "text-rose-700" : ""
              }
            >
              {hojaPreview.errores.length}
            </strong>
          </p>
        </div>

        <Button size="sm" variant="secondary" onClick={onReapply}>
          <RefreshCw className="h-3.5 w-3.5" />
          Revalidar mapeo
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        <div className="text-xs font-semibold text-[var(--text-main)]">
          Mapeo de columnas
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {allFields.map((campo) => {
            const isReq = hojaPreview.campos_requeridos.includes(campo);
            return (
              <label
                key={campo}
                className="flex flex-col gap-1 rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] p-2 text-[11px]"
              >
                <span className="font-semibold text-[var(--text-main)]">
                  {campo} {isReq && <span className="text-rose-600">*</span>}
                </span>
                <select
                  value={currentMapping[campo] ?? ""}
                  onChange={(e) =>
                    onChangeMapping(campo, e.target.value || null)
                  }
                  className="rounded-lg border border-[var(--border-soft)] bg-white px-2 py-1 text-xs"
                >
                  <option value="">(Sin asignar)</option>
                  {hojaPreview.columnas_archivo.map((col) => (
                    <option key={col} value={col}>
                      {col}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      </div>

      {hojaPreview.errores.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="text-xs font-semibold text-rose-700">
            Errores por fila ({hojaPreview.errores.length})
          </div>
          <div className="max-h-48 overflow-auto rounded-xl border border-rose-200 bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-rose-100 bg-rose-50 text-[11px] text-rose-800">
                  <th className="px-3 py-1.5">Fila</th>
                  <th className="px-3 py-1.5">Campo</th>
                  <th className="px-3 py-1.5">Motivo</th>
                </tr>
              </thead>
              <tbody className="motion-stagger-list">
                {hojaPreview.errores.map((err, idx) => (
                  <tr
                    key={idx}
                    className="border-b border-rose-50 last:border-b-0"
                  >
                    <td className="px-3 py-1.5 font-mono">{err.fila}</td>
                    <td className="px-3 py-1.5 font-medium">{err.campo}</td>
                    <td className="px-3 py-1.5 text-rose-700">{err.mensaje}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {hojaPreview.muestra.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="text-xs font-semibold text-[var(--text-main)]">
            Vista previa de filas válidas (primeras {hojaPreview.muestra.length})
          </div>
          <div className="overflow-x-auto rounded-xl border border-[var(--border-soft)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-soft)] bg-[#faf9f6] text-[11px] text-[var(--text-muted)] uppercase">
                  {sampleCols.map((col) => (
                    <th key={col} className="px-3 py-2">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="motion-stagger-list">
                {hojaPreview.muestra.map((row, idx) => (
                  <tr
                    key={idx}
                    className="border-b border-[var(--border-soft)] last:border-b-0"
                  >
                    {sampleCols.map((col) => (
                      <td key={col} className="px-3 py-1.5">
                        {String(row[col] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function StatBox({
  label,
  stats,
}: {
  label: string;
  stats: { nuevos: number; actualizados: number; sin_cambios: number };
}) {
  return (
    <div className="rounded-xl border border-emerald-200 bg-white p-3">
      <div className="font-semibold text-[var(--text-main)]">{label}</div>
      <div className="mt-1 text-[11px] text-[var(--text-muted)]">
        Nuevos: <strong className="text-emerald-700">{stats.nuevos}</strong> ·
        Actualizados:{" "}
        <strong className="text-[var(--text-main)]">{stats.actualizados}</strong> · Sin
        cambios: <strong>{stats.sin_cambios}</strong>
      </div>
    </div>
  );
}
