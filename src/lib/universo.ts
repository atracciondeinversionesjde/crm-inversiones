import type { InterestSummary } from "./tipos";

/** Subconjuntos del portafolio, para ir del todo a cada parte. */
export type Universo = "todo" | "seguimiento" | "intereses" | "aterrizadas" | "aterrizadas_interes" | "aterrizadas_directas";

export const UNIVERSOS: { id: Universo; nombre: string; ayuda: string }[] = [
  { id: "todo", nombre: "Todo", ayuda: "Intereses reportados e inversiones aterrizadas, de cualquier estatus." },
  { id: "seguimiento", nombre: "En seguimiento", ayuda: "Intereses de inversión activos que todavía no aterrizan." },
  { id: "intereses", nombre: "Intereses reportados", ayuda: "Todo lo que una RME reportó como interés de inversión, haya aterrizado o no." },
  { id: "aterrizadas", nombre: "Aterrizadas (todas)", ayuda: "Toda la inversión concretada: la que vino de un interés y la reportada directamente." },
  { id: "aterrizadas_interes", nombre: "Aterrizadas de intereses reportados", ayuda: "Intereses de inversión que la RME reportó y que ya se concretaron." },
  { id: "aterrizadas_directas", nombre: "Aterrizadas reportadas directamente", ayuda: "Inversiones que se reportaron ya concretadas, sin un interés previo registrado." },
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
