import { useEffect, useState } from "react";
import { Clock } from "../../components/icons";
import { useAppStore, type GenerationRun } from "../../app/store";

function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`
    : `${minutes}:${String(remainder).padStart(2, "0")}`;
}

export function GenerationProgress() {
  const activeRun = useAppStore((state) => state.activeGeneration);
  const [previewRun] = useState<GenerationRun | null>(() => {
    if (!import.meta.env.DEV || typeof window === "undefined") return null;
    const preview = new URLSearchParams(window.location.search).get("previewGeneration");
    if (preview !== "1") return null;
    return {
      id: "generation-progress-preview",
      startedAt: Date.now() - 46_000,
      estimatedTotalSeconds: 230,
    };
  });
  const [now, setNow] = useState(Date.now());
  const run = activeRun ?? previewRun;
  const preview = !activeRun && Boolean(previewRun);

  useEffect(() => {
    if (!activeRun) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeRun?.id]);

  if (!run) return null;

  const elapsedSeconds = preview
    ? 46
    : Math.max(0, Math.floor((now - run.startedAt) / 1000));
  const remainingSeconds = Math.max(0, run.estimatedTotalSeconds - elapsedSeconds);
  const percent = Math.min(
    95,
    Math.max(1, Math.floor((elapsedSeconds / run.estimatedTotalSeconds) * 100)),
  );

  return (
    <section
      role="status"
      aria-label="Generación de horario en curso"
      className="mx-8 mt-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-card)] px-6 py-5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 items-center gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--navy-primary)]">
            <Clock className="h-5 w-5 animate-spin" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3 text-base font-semibold text-[var(--text-main)]">
              <span>Generando horario</span>
              {preview && (
                <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-muted)]">
                  Vista previa
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              {remainingSeconds > 0
                ? "Buscando una solución..."
                : "El solver está finalizando la búsqueda."}
            </p>
          </div>
        </div>
        <div className="flex items-baseline gap-3 font-mono">
          <span className="text-sm text-[var(--text-muted)]">Tiempo estimado</span>
          <strong className="text-2xl font-semibold tabular-nums text-[var(--text-main)]">
            {formatDuration(remainingSeconds)}
          </strong>
        </div>
      </div>

      <div
        className="mt-5 h-3 overflow-hidden rounded-full bg-[var(--bg-subtle)]"
        role="progressbar"
        aria-label="Progreso estimado de la búsqueda"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`Progreso basado en el tiempo límite; restan aproximadamente ${formatDuration(remainingSeconds)}`}
      >
        <div
          className="h-full rounded-full bg-[var(--navy-primary)] transition-[width] duration-1000 ease-linear"
          style={{ width: `${percent}%` }}
        />
      </div>
    </section>
  );
}
