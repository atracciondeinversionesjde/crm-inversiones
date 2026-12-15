const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export function fechaCorta(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** Formato usado en la línea "Ref.:" de los notices: DD.MM.AAAA */
export function fechaRef(iso: string | null | undefined): string {
  if (!iso) return "s/f";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

export function fechaLarga(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} de ${MESES[m - 1]} de ${y}`;
}

export function hoyISO(): string {
  const now = new Date();
  const local = new Date(now.toLocaleString("en-US", { timeZone: "America/Mexico_City" }));
  const y = local.getFullYear();
  const m = String(local.getMonth() + 1).padStart(2, "0");
  const d = String(local.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function diasEntre(desdeISO: string, hastaISO: string = hoyISO()): number {
  const a = Date.UTC(+desdeISO.slice(0, 4), +desdeISO.slice(5, 7) - 1, +desdeISO.slice(8, 10));
  const b = Date.UTC(+hastaISO.slice(0, 4), +hastaISO.slice(5, 7) - 1, +hastaISO.slice(8, 10));
  return Math.round((b - a) / 86400000);
}

export function sumarDias(iso: string, dias: number): string {
  const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + dias));
  return d.toISOString().slice(0, 10);
}

/** $1,639 M · $25 M · $1.5 M */
export function mdd(v: number | null | undefined, vacio = "—"): string {
  if (v == null || !isFinite(v) || v === 0) return vacio;
  const m = v / 1e6;
  if (m >= 1000) return `$${(m / 1000).toLocaleString("es-MX", { maximumFractionDigits: 2 })} mil M`;
  return `$${m.toLocaleString("es-MX", { maximumFractionDigits: m < 10 ? 1 : 0 })} M`;
}

export function usd(v: number | null | undefined): string {
  if (v == null) return "—";
  return v.toLocaleString("es-MX", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export function plural(n: number, uno: string, varios: string) {
  return `${n.toLocaleString("es-MX")} ${n === 1 ? uno : varios}`;
}

/** Fecha y hora en la zona de la Ciudad de México: 17/12/2026 10:42 */
export function fechaHora(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("es-MX", {
    timeZone: "America/Mexico_City", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  }).replace(",", "");
}

/** Día (AAAA-MM-DD) de un timestamp en la zona de la Ciudad de México */
export function diaMX(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}

export const ORIGEN_NOMBRE: Record<string, string> = {
  importacion: "importado de la hoja original",
  correo: "correo reenviado",
  pdf: "PDF capturado",
  imagen: "captura de pantalla",
  texto: "texto capturado",
  manual: "registro manual",
};
