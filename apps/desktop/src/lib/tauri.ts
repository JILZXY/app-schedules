import { invoke } from "@tauri-apps/api/core";

/**
 * Único punto de entrada en el frontend para invocar comandos Tauri.
 * Ningún otro archivo de src/ debe importar directamente desde @tauri-apps/api.
 */
export function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    "__TAURI_INTERNALS__" in (window as unknown as Record<string, unknown>)
  );
}

export async function invokeCommand<T>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<T> {
  return invoke<T>(cmd, args);
}
