"use client";
import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { mdd, plural } from "@/lib/formato";

export type Segmento = { clave: string; nombre: string; n: number; monto: number; color: string; href?: string; ayuda?: string };

/**
 * Barra apilada de estados (p. ej. avance del PDE): el ancho es proporcional al número o al monto;
 * leyenda con nombre, número y monto (el color nunca va solo); clic en un segmento o en la leyenda abre la lista.
 */
export function BarraEstados({ segmentos, por = "n", unidad = ["registro", "registros"], titulo }: { segmentos: Segmento[]; por?: "n" | "monto"; unidad?: [string, string]; titulo: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const total = segmentos.reduce((s, x) => s + (por === "n" ? x.n : x.monto), 0);
  const visibles = segmentos.filter((s) => (por === "n" ? s.n : s.monto) > 0);
  return (
    <div aria-label={titulo}>
      {total > 0 ? (
        <div className="flex h-4 gap-[2px] rounded" role="img" aria-label={`${titulo}: ${visibles.map((s) => `${s.nombre} ${s.n}`).join(", ")}`}>
          {visibles.map((s, k) => {
            const v = por === "n" ? s.n : s.monto;
            const barra = (
              <span
                className={clsx("block h-full transition-opacity", k === 0 && "rounded-l", k === visibles.length - 1 && "rounded-r", hover && hover !== s.clave && "opacity-40")}
                style={{ background: s.color }}
              />
            );
            return (
              <span
                key={s.clave}
                className="block h-full min-w-[3px] relative"
                style={{ width: `${(v / total) * 100}%` }}
                onMouseEnter={() => setHover(s.clave)}
                onMouseLeave={() => setHover(null)}
                title={`${s.nombre}: ${plural(s.n, unidad[0], unidad[1])} · ${mdd(s.monto, "$0")}${s.ayuda ? ` — ${s.ayuda}` : ""}`}
              >
                {s.href ? <Link href={s.href} className="block h-full">{barra}</Link> : barra}
              </span>
            );
          })}
        </div>
      ) : (
        <div className="h-4 rounded bg-surface-2" />
      )}
      <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[12.5px]">
        {segmentos.map((s) => {
          const c = (
            <>
              <span className="inline-block w-2.5 h-2.5 rounded-sm mr-1.5 align-middle" style={{ background: s.color }} />
              <span className="text-ink-2">{s.nombre}</span> <b className="num">{s.n}</b>
              {s.monto > 0 && <span className="text-ink-3 num"> · {mdd(s.monto)}</span>}
            </>
          );
          return (
            <li key={s.clave} onMouseEnter={() => setHover(s.clave)} onMouseLeave={() => setHover(null)} title={s.ayuda} className={clsx(!s.n && "opacity-50")}>
              {s.href && s.n ? <Link href={s.href} className="hover:underline">{c}</Link> : c}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
