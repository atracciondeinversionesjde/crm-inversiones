import type { InterestSummary } from "./tipos";

/** Subconjuntos del portafolio, para ir del todo a cada parte. */
export type Universo = "todo" | "seguimiento" | "intereses" | "aterrizadas" | "aterrizadas_interes" | "aterrizadas_directas";

export const UNIVERSOS: { id: Universo; nombre: string; ayuda: string }[] = [
  { id: "todo", nombre: "Todo el portafolio", ayuda: "Todos los registros: intereses de inversión e inversiones aterrizadas, de cualquier estatus." },
  { id: "seguimiento", nombre: "Intereses activos (aún sin aterrizar)", ayuda: "Intereses de inversión que se siguen trabajando y todavía no se concretan." },
  { id: "intereses", nombre: "Todos los intereses reportados (cualquier estatus)", ayuda: "Todo lo que una RME reportó como interés de inversión: activo, aterrizado, dormido o descartado." },
  { id: "aterrizadas", nombre: "Toda la inversión aterrizada", ayuda: "Toda la inversión que ya se concretó, haya empezado o no como interés reportado." },
  { id: "aterrizadas_interes", nombre: "Aterrizada que empezó como interés", ayuda: "Intereses de inversión reportados por una RME que ya se concretaron." },
  { id: "aterrizadas_directas", nombre: "Aterrizada sin interés previo", ayuda: "Inversiones que se reportaron ya concretadas, sin un interés de inversión registrado antes." },
];

export function enUniverso(i: InterestSummary, u: Universo): boolean {
  const aterrizada = i.etapa === "aterrizado";
  switch (u) {
    case "todo":
      return true;
    case "seguimiento":
      return i.origen_registro === "interes" && i.estatus === "activo" && !aterrizada;
    case "intereses":
      return i.origen_registro === "interes";
    case "aterrizadas":
      return aterrizada;
    case "aterrizadas_interes":
      return aterrizada && i.origen_registro === "interes";
    case "aterrizadas_directas":
      return aterrizada && i.origen_registro === "aterrizaje";
  }
}

/** Monto que se suma: para las aterrizadas, el monto aterrizado (si se conoce); para el resto, el estimado. */
export function montoDe(i: InterestSummary): number {
  if (i.etapa === "aterrizado") return i.monto_aterrizado_usd ?? i.monto_usd ?? 0;
  return i.monto_usd ?? 0;
}

export type FiltroPDE = "" | "aprobado" | "no_aprobado";
export function enPDE(i: InterestSummary, f: FiltroPDE) {
  if (!f) return true;
  return f === "aprobado" ? i.pipe_registro === "aprobado" : i.pipe_registro !== "aprobado";
}

export type FiltroMonto = "" | "con" | "sin";
export const tieneMonto = (i: InterestSummary) => montoDe(i) > 0;
export function enMonto(i: InterestSummary, f: FiltroMonto) {
  if (!f) return true;
  return f === "con" ? tieneMonto(i) : !tieneMonto(i);
}
