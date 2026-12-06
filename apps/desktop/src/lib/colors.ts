/** Colores vivos para distinguir materias y docentes sobre la interfaz oscura. */
export const COLOR_PALETTE = [
  "#05B2DC",
  "#E8AA14",
  "#9FD356",
  "#F07167",
  "#B69AF4",
  "#62C8A5",
  "#F28A4B",
  "#E974A6",
  "#7FA7F5",
  "#C9C85D",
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
  const match = /^#?([\da-f]{6})$/i.exec(hex.trim());
  if (!match) return "#101010";

  const channels = match[1].match(/.{2}/g);
  if (!channels) return "#101010";

  const linear = channels.map((channel) => {
    const value = Number.parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance =
    0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  const darkLuminance = 0.0052;
  const darkContrast = (luminance + 0.05) / (darkLuminance + 0.05);
  const lightContrast = 1.05 / (luminance + 0.05);

  return darkContrast >= lightContrast ? "#101010" : "#F4F4F4";
}
