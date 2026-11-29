"use client";
import { useState } from "react";

export type Barra = {
  clave: string;
  etiqueta: string;
  valor: number;
  texto: string; // valor formateado
  color?: string;
  detalle?: string; // tooltip adicional
  href?: string;
};

/** Barras horizontales con etiqueta directa, tooltip al pasar el cursor y clic para filtrar. */
export function Barras({ datos, titulo, vacio = "Sin datos", alto = 22 }: { datos: Barra[]; titulo: string; vacio?: string; alto?: number }) {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(...datos.map((d) => d.valor), 0);
  if (!datos.length || max === 0) return <p className="text-ink-3 text-sm">{vacio}</p>;
  return (
    <div role="table" aria-label={titulo} className="space-y-1.5">
      {datos.map((d) => {
        const pct = max ? (d.valor / max) * 100 : 0;
        const contenido = (
          <div
            role="row"
            className="grid grid-cols-[minmax(90px,34%)_1fr] items-center gap-2 group"
            onMouseEnter={() => setHover(d.clave)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(d.clave)}
            onBlur={() => setHover(null)}
          >
            <span role="cell" className="text-[12.5px] text-ink-2 truncate" title={d.etiqueta}>
              {d.etiqueta}
            </span>
            <span role="cell" className="relative flex items-center gap-2" style={{ height: alto }}>
              <span
                className="h-full rounded-r-[4px] transition-opacity"
                style={{
                  width: `max(${pct}%, ${d.valor > 0 ? 3 : 0}px)`,
                  background: d.color ?? "var(--seq-5)",
                  opacity: hover && hover !== d.clave ? 0.45 : 1,
                }}
              />
              <span className="text-[12px] font-semibold num text-ink whitespace-nowrap">{d.texto}</span>
              {hover === d.clave && d.detalle && (
                <span className="absolute left-0 -top-9 z-20 card px-2 py-1 text-[12px] shadow-md whitespace-nowrap pointer-events-none">
                  <b>{d.etiqueta}</b> · {d.detalle}
                </span>
              )}
            </span>
          </div>
        );
        return d.href ? (
          <a key={d.clave} href={d.href} className="block rounded hover:bg-surface-2 px-1 -mx-1">
            {contenido}
          </a>
        ) : (
          <div key={d.clave} className="px-1 -mx-1">
            {contenido}
          </div>
        );
      })}
    </div>
  );
}

/** Columnas verticales (serie temporal simple, una sola serie). */
export function Columnas({ datos, titulo }: { datos: Barra[]; titulo: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(...datos.map((d) => d.valor), 1);
  return (
    <div aria-label={titulo} role="img">
      <div className="flex items-end gap-[2px] h-36 border-b border-line">
        {datos.map((d) => (
          <div
            key={d.clave}
            className="flex-1 h-full flex flex-col justify-end items-center relative"
            onMouseEnter={() => setHover(d.clave)}
            onMouseLeave={() => setHover(null)}
          >
            {hover === d.clave && (
              <span className="absolute -top-8 z-20 card px-2 py-1 text-[12px] shadow-md whitespace-nowrap pointer-events-none">
                <b>{d.etiqueta}</b> · {d.texto}
              </span>
            )}
            <span
              className="w-full max-w-[34px] rounded-t-[4px]"
              style={{ height: `${(d.valor / max) * 100}%`, minHeight: d.valor ? 3 : 0, background: "var(--seq-5)", opacity: hover && hover !== d.clave ? 0.45 : 1 }}
            />
          </div>
        ))}
      </div>
      <div className="flex gap-[2px] mt-1">
        {datos.map((d, k) => (
          <span key={d.clave} className="flex-1 text-center text-[10.5px] text-ink-3 truncate">
            {k % Math.ceil(datos.length / 12) === 0 ? d.etiqueta : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
