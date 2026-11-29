import { useEffect, useState } from "react";
import { Modal } from "../../components/ui/Modal";
import { DIAS, HORAS } from "../../lib/format";
import { getCeldasVersion } from "../../lib/tauri";
import type { CeldaVersion, HorarioVersionResumen } from "../../lib/types";

interface VersionCompareModalProps {
  open: boolean;
  versiones: HorarioVersionResumen[];
  initialVersionAId: string | null;
  onClose: () => void;
}

export function VersionCompareModal({
  open,
  versiones,
  initialVersionAId,
  onClose,
}: VersionCompareModalProps) {
  const [verAId, setVerAId] = useState<string>("");
  const [verBId, setVerBId] = useState<string>("");
  const [celdasA, setCeldasA] = useState<CeldaVersion[]>([]);
  const [celdasB, setCeldasB] = useState<CeldaVersion[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || versiones.length < 2) return;
    const first = initialVersionAId && versiones.some((v) => v.id === initialVersionAId)
      ? initialVersionAId
      : versiones[0].id;
    const second = versiones.find((v) => v.id !== first)?.id ?? versiones[0].id;
    setVerAId(first);
    setVerBId(second);
  }, [open, versiones, initialVersionAId]);

  useEffect(() => {
    if (!open || !verAId || !verBId) return;
    let active = true;
    setLoading(true);
    Promise.all([getCeldasVersion(verAId), getCeldasVersion(verBId)])
      .then(([a, b]) => {
        if (!active) return;
        setCeldasA(a);
        setCeldasB(b);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, verAId, verBId]);

  const verA = versiones.find((v) => v.id === verAId) ?? null;
  const verB = versiones.find((v) => v.id === verBId) ?? null;

  const setA = new Set(celdasA.map((c) => `${c.encuentro_id}|${c.dia}|${c.hora}`));
  const setB = new Set(celdasB.map((c) => `${c.encuentro_id}|${c.dia}|${c.hora}`));

  const soloEnA = celdasA.filter(
    (c) => !setB.has(`${c.encuentro_id}|${c.dia}|${c.hora}`),
  );
  const soloEnB = celdasB.filter(
    (c) => !setA.has(`${c.encuentro_id}|${c.dia}|${c.hora}`),
  );

  const diaTxt = (d: number) => DIAS.find((x) => x.dia === d)?.corto ?? `D${d}`;
  const horaTxt = (h: number) => HORAS.find((x) => x.hora === h)?.rango ?? `H${h}`;

  return (
    <Modal
      open={open}
      title="Comparar versiones"
      subtitle="Compara KPIs y diferencias de asignación entre dos versiones guardadas."
      onClose={onClose}
      maxWidthClass="max-w-3xl"
    >
      <div className="flex flex-col gap-4 text-xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-[var(--text-main)]">Versión A</span>
            <select
              value={verAId}
              onChange={(e) => setVerAId(e.target.value)}
              className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2"
            >
              {versiones.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nombre} ({v.estado})
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-[var(--text-main)]">Versión B</span>
            <select
              value={verBId}
              onChange={(e) => setVerBId(e.target.value)}
              className="rounded-xl border border-[var(--border-soft)] bg-white px-3 py-2"
            >
              {versiones.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nombre} ({v.estado})
                </option>
              ))}
            </select>
          </label>
        </div>

        {verA && verB && (
          <div className="overflow-x-auto rounded-xl border border-[var(--border-soft)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-soft)] bg-[#faf9f6] text-[11px] text-[var(--text-muted)] uppercase">
                  <th className="px-3 py-2">Métrica</th>
                  <th className="px-3 py-2 text-right">{verA.nombre}</th>
                  <th className="px-3 py-2 text-right">{verB.nombre}</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-[var(--border-soft)]">
                  <td className="px-3 py-2">Estado / Solver</td>
                  <td className="px-3 py-2 text-right">{verA.estado} ({verA.solver_estado ?? "manual"})</td>
                  <td className="px-3 py-2 text-right">{verB.estado} ({verB.solver_estado ?? "manual"})</td>
                </tr>
                <tr className="border-b border-[var(--border-soft)]">
                  <td className="px-3 py-2">% bloques 2 h</td>
                  <td className="px-3 py-2 text-right font-mono">
                    {verA.kpis ? `${(verA.kpis.pct_bloques_2h * 100).toFixed(1)} %` : "—"}
                  </td>
                  <td className="px-3 py-2 text-right font-mono">
                    {verB.kpis ? `${(verB.kpis.pct_bloques_2h * 100).toFixed(1)} %` : "—"}
                  </td>
                </tr>
                <tr className="border-b border-[var(--border-soft)]">
                  <td className="px-3 py-2">Huecos / grupo-sem</td>
                  <td className="px-3 py-2 text-right font-mono">
                    {verA.kpis ? verA.kpis.huecos_grupo.toFixed(2) : "—"}
                  </td>
                  <td className="px-3 py-2 text-right font-mono">
                    {verB.kpis ? verB.kpis.huecos_grupo.toFixed(2) : "—"}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2">Celdas colocadas</td>
                  <td className="px-3 py-2 text-right font-mono">{verA.total_celdas}</td>
                  <td className="px-3 py-2 text-right font-mono">{verB.total_celdas}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {loading ? (
          <div className="p-4 text-center text-[var(--text-muted)]">
            Comparando celdas...
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] p-3">
              <div className="font-semibold text-[var(--text-main)]">
                Solo en A ({soloEnA.length})
              </div>
              <ul className="mt-1.5 max-h-40 space-y-1 overflow-y-auto text-[11px] text-[var(--text-muted)]">
                {soloEnA.slice(0, 30).map((c, i) => (
                  <li key={i}>
                    <strong>{c.grupo_id}</strong> · {c.asignatura_nombre} ({diaTxt(c.dia)} {horaTxt(c.hora)})
                  </li>
                ))}
                {soloEnA.length === 0 && <li>Sin diferencias.</li>}
              </ul>
            </div>
            <div className="rounded-xl border border-[var(--border-soft)] bg-[#faf9f6] p-3">
              <div className="font-semibold text-[var(--text-main)]">
                Solo en B ({soloEnB.length})
              </div>
              <ul className="mt-1.5 max-h-40 space-y-1 overflow-y-auto text-[11px] text-[var(--text-muted)]">
                {soloEnB.slice(0, 30).map((c, i) => (
                  <li key={i}>
                    <strong>{c.grupo_id}</strong> · {c.asignatura_nombre} ({diaTxt(c.dia)} {horaTxt(c.hora)})
                  </li>
                ))}
                {soloEnB.length === 0 && <li>Sin diferencias.</li>}
              </ul>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
