export const DIAS = [
  { dia: 1, nombre: "Lunes", corto: "Lun" },
  { dia: 2, nombre: "Martes", corto: "Mar" },
  { dia: 3, nombre: "Miércoles", corto: "Mié" },
  { dia: 4, nombre: "Jueves", corto: "Jue" },
  { dia: 5, nombre: "Viernes", corto: "Vie" },
] as const;

export const HORAS = [
  { hora: 1, rango: "08:00–09:00" },
  { hora: 2, rango: "09:00–10:00" },
  { hora: 3, rango: "10:00–11:00" },
  { hora: 4, rango: "11:00–12:00" },
  { hora: 5, rango: "12:00–13:00" },
  { hora: 6, rango: "13:00–14:00" },
  { hora: 7, rango: "14:00–15:00" },
  { hora: 8, rango: "15:00–16:00" },
] as const;

export const PERIODOS_SUGERIDOS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export function formatPeriodo(periodo: number | string): string {
  const parsed = typeof periodo === "number" ? periodo : Number.parseInt(periodo.trim(), 10);
  if (Number.isNaN(parsed) || parsed < 1) {
    return String(periodo).trim();
  }
  return String(parsed).padStart(2, "0");
}

export function getInitials(nombre: string): string {
  const parts = nombre
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
