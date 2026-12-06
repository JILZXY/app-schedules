import { useAppStore } from "../app/store";
import type { GenerarParams, GenerarResult } from "./types";
import { generarHorario } from "./tauri";

export async function runTrackedGeneration(
  params: GenerarParams = {},
): Promise<GenerarResult> {
  const phase1Seconds = params.fase1_time_limit_seconds ?? 30;
  const phase2Seconds = params.time_limit_seconds ?? 180;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const startedAt = Date.now();
  const begin = useAppStore.getState().beginGeneration;

  const accepted = begin({
    id: runId,
    startedAt,
    estimatedTotalSeconds: Math.max(10, phase1Seconds + phase2Seconds + 20),
  });
  if (!accepted) {
    throw new Error("Ya hay una generación en curso. Espera a que termine antes de iniciar otra.");
  }

  useAppStore.getState().setMotionPause("generacion", true);
  try {
    const result = await generarHorario(params);
    useAppStore.getState().finishGeneration(runId, result);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    useAppStore.getState().failGeneration(runId, message);
    throw error;
  } finally {
    useAppStore.getState().setMotionPause("generacion", false);
  }
}
