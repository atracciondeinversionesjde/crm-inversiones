import type { InterestSummary, Reconocimiento } from "./tipos";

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

// ======================================================================
// Filtros combinables del portafolio: origen × situación × PDE × reconocimiento
// ======================================================================
export type FiltroOrigen = "" | "interes" | "aterrizaje";
export type FiltroSituacion = "" | "seguimiento" | "aterrizada" | "dormido" | "descartado";
export type FiltroPDEInteres = "" | "aprobado" | "preaprobado" | "no_registrado" | "rechazado" | "no_aprobado";
export type FiltroReconocimiento = "" | "registrado_pde" | "preaprobado" | "carta" | "sin_carta" | "rechazado" | "sin_registro" | "con_carta" | "sin_reconocimiento";
export type Filtros = { origen: FiltroOrigen; situacion: FiltroSituacion; pde: FiltroPDEInteres; reconocimiento: FiltroReconocimiento };
export const SIN_FILTROS: Filtros = { origen: "", situacion: "", pde: "", reconocimiento: "" };

export const ORIGENES: { id: Exclude<FiltroOrigen, "">; nombre: string; ayuda: string }[] = [
  { id: "interes", nombre: "Reportado como interés", ayuda: "Una RME lo reportó como interés de inversión antes de concretarse." },
  { id: "aterrizaje", nombre: "No reportado como interés", ayuda: "Se registró ya como inversión concretada, sin un interés de inversión previo." },
];
export const SITUACIONES: { id: Exclude<FiltroSituacion, "">; nombre: string; ayuda: string }[] = [
  { id: "seguimiento", nombre: "En seguimiento (activo, sin aterrizar)", ayuda: "Intereses que se siguen trabajando y todavía no se concretan." },
  { id: "aterrizada", nombre: "Aterrizada", ayuda: "La inversión ya se concretó." },
  { id: "dormido", nombre: "Dormida", ayuda: "Sin novedades por largo tiempo; se conserva." },
  { id: "descartado", nombre: "Descartada", ayuda: "Se cerró sin éxito." },
];
export const PDE_INTERES: { id: Exclude<FiltroPDEInteres, "" | "no_aprobado">; nombre: string }[] = [
  { id: "aprobado", nombre: "Interés registrado en el PDE" },
  { id: "preaprobado", nombre: "Interés pre-aprobado (en espera del PDE)" },
  { id: "no_registrado", nombre: "Interés no registrado en el PDE" },
  { id: "rechazado", nombre: "Interés rechazado en el PDE" },
];
export const RECONOCIMIENTO_FILTRO: { id: Exclude<FiltroReconocimiento, "">; nombre: string }[] = [
  { id: "con_carta", nombre: "Aterrizada con carta (registrada o pre-aprobada)" },
  { id: "sin_reconocimiento", nombre: "Aterrizada sin carta o rechazada (no cuenta en el PDE)" },
  { id: "registrado_pde", nombre: "· registrada en el PDE (con carta)" },
  { id: "preaprobado", nombre: "· pre-aprobada (en espera del PDE)" },
  { id: "sin_carta", nombre: "· sin carta" },
  { id: "rechazado", nombre: "· rechazada en el PDE" },
];

/** La aterrizada tiene carta de reconocimiento (con carta queda registrada en el PDE; o está pre-aprobada). Sin carta no cuenta como logro de la RME en el PDE. */
export function conCarta(i: InterestSummary): boolean {
  const r = reconocimientoDe(i);
  return r === "preaprobado" || r === "registrado_pde";
}

export function situacionDe(i: InterestSummary): Exclude<FiltroSituacion, ""> {
  if (i.etapa === "aterrizado") return "aterrizada";
  if (i.estatus === "dormido") return "dormido";
  if (i.estatus === "descartado") return "descartado";
  return "seguimiento";
}
/** Estado de la aterrizada en el PDE. Tener carta equivale a estar registrada («carta» se lee como «registrado_pde»). */
export const reconocimientoDe = (i: InterestSummary): Exclude<Reconocimiento, "carta"> => {
  const r = i.reconocimiento ?? (i.cartas > 0 ? "registrado_pde" : "sin_carta");
  return r === "carta" ? "registrado_pde" : r;
};

export function enFiltros(i: InterestSummary, f: Partial<Filtros>): boolean {
  if (f.origen && i.origen_registro !== f.origen) return false;
  if (f.situacion && situacionDe(i) !== f.situacion) return false;
  if (f.pde) {
    if (f.pde === "no_aprobado" ? i.pipe_registro === "aprobado" : i.pipe_registro !== f.pde) return false;
  }
  if (f.reconocimiento) {
    if (i.etapa !== "aterrizado") return false;
    const r = reconocimientoDe(i);
    const ok =
      f.reconocimiento === "sin_registro" ? r !== "registrado_pde" && r !== "preaprobado" // sin carta o rechazada (enlaces anteriores)
      : f.reconocimiento === "con_carta" ? conCarta(i)
      : f.reconocimiento === "sin_reconocimiento" ? !conCarta(i)
      : r === (f.reconocimiento === "carta" ? "registrado_pde" : f.reconocimiento);
    if (!ok) return false;
  }
  return true;
}

/** Enlaces antiguos (?universo=…) a la combinación equivalente de filtros. */
export function filtrosDeUniverso(u: string | undefined): Partial<Filtros> {
  switch (u) {
    case "seguimiento": return { origen: "interes", situacion: "seguimiento" };
    case "intereses": return { origen: "interes" };
    case "aterrizadas": return { situacion: "aterrizada" };
    case "aterrizadas_interes": return { origen: "interes", situacion: "aterrizada" };
    case "aterrizadas_directas": return { origen: "aterrizaje", situacion: "aterrizada" };
    default: return {};
  }
}

export function filtrosDeParams(p: Record<string, string | undefined>): Filtros {
  const u = filtrosDeUniverso(p.universo);
  return {
    origen: ((p.origen as FiltroOrigen) || u.origen || "") as FiltroOrigen,
    situacion: ((p.situacion as FiltroSituacion) || u.situacion || "") as FiltroSituacion,
    pde: ((p.pde as FiltroPDEInteres) || "") as FiltroPDEInteres,
    reconocimiento: ((p.reconocimiento as FiltroReconocimiento) || "") as FiltroReconocimiento,
  };
}

export function paramsDeFiltros(f: Partial<Filtros>, q = new URLSearchParams()) {
  for (const k of ["origen", "situacion", "pde", "reconocimiento"] as const) if (f[k]) q.set(k, f[k]!);
  return q;
}

/** Descripción en palabras de la combinación elegida. */
export function describirFiltros(f: Filtros): string {
  const partes = [
    ORIGENES.find((o) => o.id === f.origen)?.nombre,
    f.reconocimiento && f.situacion === "aterrizada" ? null : SITUACIONES.find((o) => o.id === f.situacion)?.nombre,
    f.pde === "no_aprobado" ? "Interés no aprobado en el PDE" : PDE_INTERES.find((o) => o.id === f.pde)?.nombre,
    RECONOCIMIENTO_FILTRO.find((o) => o.id === f.reconocimiento)?.nombre.replace(/^· /, "Aterrizada "),
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Todo el portafolio";
}
