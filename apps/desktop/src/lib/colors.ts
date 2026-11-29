/**
 * Paleta pastel/nítida de 24 colores para asignaturas y docentes.
 * Debe mantenerse sincronizada con COLOR_PALETTE en src-tauri/src/commands/datos.rs.
 */
export const COLOR_PALETTE = [
  "#DBEAFE",
  "#FCE7F3",
  "#EDE9FE",
  "#DCFCE7",
  "#FEF3C7",
  "#FFE4E6",
  "#CCFBF1",
  "#E0E7FF",
  "#FFEDD5",
  "#F3E8FF",
  "#D1FAE5",
  "#FEF9C3",
  "#E0F2FE",
  "#FAE8FF",
  "#ECFCCB",
  "#FDE68A",
  "#C7D2FE",
  "#A7F3D0",
  "#FBCFE8",
  "#DDD6FE",
  "#BAE6FD",
  "#FED7AA",
  "#99F6E4",
  "#FECDD3",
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
    return "#1B2430";
  }
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return "#1B2430";
  }
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#1B2430" : "#FFFFFF";
}
