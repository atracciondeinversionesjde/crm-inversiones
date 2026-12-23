"use client";
import clsx from "clsx";
import { ORIGENES, PDE_INTERES, RECONOCIMIENTO_FILTRO, SIN_FILTROS, SITUACIONES, type Filtros } from "@/lib/universo";

/** Cuatro filtros independientes que se combinan: origen, situación, PDE (como interés) y reconocimiento (aterrizadas). */
export function FiltrosPortafolio({ f, on, className }: { f: Filtros; on: (f: Filtros) => void; className?: string }) {
  const set = <K extends keyof Filtros>(k: K, v: Filtros[K]) => {
    const n = { ...f, [k]: v };
    // el reconocimiento solo aplica a lo aterrizado
    if (k === "reconocimiento" && v && n.situacion && n.situacion !== "aterrizada") n.situacion = "aterrizada";
    if (k === "situacion" && v && v !== "aterrizada") n.reconocimiento = "";
    on(n);
  };
  const activo = (v: string) => (v ? "!border-accent font-semibold" : "");
  const hay = f.origen || f.situacion || f.pde || f.reconocimiento;
  return (
    <div className={clsx("flex flex-wrap gap-2 items-center", className)}>
      <select className={clsx("select !w-auto", activo(f.origen))} value={f.origen} onChange={(e) => set("origen", e.target.value as Filtros["origen"])} aria-label="Origen">
        <option value="">Origen: todos</option>
        {ORIGENES.map((o) => <option key={o.id} value={o.id} title={o.ayuda}>{o.nombre}</option>)}
      </select>
      <select className={clsx("select !w-auto", activo(f.situacion))} value={f.situacion} onChange={(e) => set("situacion", e.target.value as Filtros["situacion"])} aria-label="Situación">
        <option value="">Situación: todas</option>
        {SITUACIONES.map((o) => <option key={o.id} value={o.id} title={o.ayuda}>{o.nombre}</option>)}
      </select>
      <select className={clsx("select !w-auto", activo(f.pde))} value={f.pde === "no_aprobado" ? "no_registrado" : f.pde} onChange={(e) => set("pde", e.target.value as Filtros["pde"])} aria-label="PDE (interés)">
        <option value="">PDE (como interés): todos</option>
        {PDE_INTERES.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
      </select>
      <select className={clsx("select !w-auto", activo(f.reconocimiento))} value={f.reconocimiento} onChange={(e) => set("reconocimiento", e.target.value as Filtros["reconocimiento"])} aria-label="Reconocimiento (aterrizadas)">
        <option value="">Reconocimiento (aterrizadas): todos</option>
        {RECONOCIMIENTO_FILTRO.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
      </select>
      {hay && <button className="btn btn-sm" onClick={() => on(SIN_FILTROS)}>Quitar filtros</button>}
    </div>
  );
}
