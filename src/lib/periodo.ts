/**
 * Periodo del tablero: conjunto de meses ("YYYY-MM"), con selección múltiple de meses y años.
 * Vacío = todo el tiempo.
 */
export type Periodo = string[];

export const MESES_CORTO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_LARGO = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export const claveMes = (anio: number, mes: number) => `${anio}-${String(mes + 1).padStart(2, "0")}`; // mes 0-11
export const mesActual = (hoy: string) => hoy.slice(0, 7);

/** Meses de un año que ya ocurrieron (o todos si el año ya pasó). */
export function mesesDeAnio(anio: number, hoy: string): string[] {
  const [ay, am] = [Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7))];
  const n = anio < ay ? 12 : anio === ay ? am : 0;
  return Array.from({ length: n }, (_, m) => claveMes(anio, m));
}

export function enPeriodo(fecha: string | null | undefined, p: Periodo): boolean {
  if (!p.length) return true;
  return !!fecha && p.includes(fecha.slice(0, 7));
}

/** Atajos de periodo. */
export function atajo(id: "todo" | "anio" | "anio_pasado" | "doce" | "trimestre" | "mes_pasado", hoy: string): Periodo {
  const ay = Number(hoy.slice(0, 4)), am = Number(hoy.slice(5, 7)) - 1;
  const atras = (k: number) => {
    const d = new Date(ay, am - k, 1);
    return claveMes(d.getFullYear(), d.getMonth());
  };
  switch (id) {
    case "todo": return [];
    case "anio": return mesesDeAnio(ay, hoy);
    case "anio_pasado": return mesesDeAnio(ay - 1, hoy);
    case "doce": return Array.from({ length: 12 }, (_, k) => atras(11 - k));
    case "trimestre": {
      const ini = Math.floor(am / 3) * 3;
      return Array.from({ length: am - ini + 1 }, (_, k) => claveMes(ay, ini + k));
    }
    case "mes_pasado": return [atras(1)];
  }
}

/** Texto corto: «2026», «ene–mar 2026», «ene, mar y dic 2026 · nov 2025», «Todo el tiempo». */
export function describirPeriodo(p: Periodo, hoy: string): string {
  if (!p.length) return "Todo el tiempo";
  const porAnio = new Map<number, number[]>();
  for (const k of [...new Set(p)].sort()) {
    const a = Number(k.slice(0, 4));
    (porAnio.get(a) ?? porAnio.set(a, []).get(a)!).push(Number(k.slice(5, 7)) - 1);
  }
  const partes = [...porAnio.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([anio, ms]) => {
      const completos = mesesDeAnio(anio, hoy).length;
      if (ms.length === completos && completos > 0) return anio === Number(hoy.slice(0, 4)) && completos < 12 ? `${anio} (ene–${MESES_CORTO[completos - 1]})` : String(anio);
      if (ms.length === 1) return `${MESES_LARGO[ms[0]]} ${anio}`;
      // agrupa meses contiguos
      const tramos: string[] = [];
      let ini = ms[0], prev = ms[0];
      for (const m of [...ms.slice(1), -9]) {
        if (m === prev + 1) { prev = m; continue; }
        tramos.push(ini === prev ? MESES_CORTO[ini] : prev === ini + 1 ? `${MESES_CORTO[ini]}, ${MESES_CORTO[prev]}` : `${MESES_CORTO[ini]}–${MESES_CORTO[prev]}`);
        ini = prev = m;
      }
      const t = tramos.join(", ");
      const i = t.lastIndexOf(", ");
      return `${i > 0 ? `${t.slice(0, i)} y ${t.slice(i + 2)}` : t} ${anio}`;
    });
  return partes.join(" · ");
}

export const periodoDeParam = (s: string | undefined | null): Periodo => (s ? s.split(",").filter((x) => /^\d{4}-\d{2}$/.test(x)) : []);
export const paramDePeriodo = (p: Periodo) => [...new Set(p)].sort().join(",");
