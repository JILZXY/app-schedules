/**
 * Paleta pastel para asignaturas y docentes. Se mantiene igual que el
 * valor por defecto aplicado al importar o crear registros en Tauri.
 */
export const COLOR_PALETTE = [
  "#F2C6C6",
  "#F5D9A8",
  "#C8E6C9",
  "#B3D9F2",
  "#D9C8F2",
  "#F2E6B3",
  "#BFE8E0",
  "#F2B8D0",
  "#C6D6F2",
  "#E8D5B5",
] as const;

export function getNextFreeColor(usedColors: readonly string[]): string {
  const used = new Set(usedColors.map((c) => c.trim().toUpperCase()));
  for (const color of COLOR_PALETTE) {
    if (!used.has(color)) {
      return color;
    }
  }
  return COLOR_PALETTE[usedColors.length % COLOR_PALETTE.length];
}

export function getContrastTextColor(hex: string): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) {
    return "#1A202C";
  }
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return "#1A202C";
  }
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#1A202C" : "#FFFFFF";
}
