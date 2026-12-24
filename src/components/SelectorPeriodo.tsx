"use client";
import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { atajo, claveMes, describirPeriodo, MESES_CORTO, mesesDeAnio, type Periodo } from "@/lib/periodo";

const ATAJOS = [
  { id: "todo", nombre: "Todo" },
  { id: "anio", nombre: "Este año" },
  { id: "trimestre", nombre: "Este trimestre" },
  { id: "doce", nombre: "Últimos 12 meses" },
  { id: "mes_pasado", nombre: "Mes pasado" },
  { id: "anio_pasado", nombre: "Año pasado" },
] as const;

/** Selector de periodo: meses y años, con selección múltiple. */
export function SelectorPeriodo({ valor, on, anios, hoy }: { valor: Periodo; on: (p: Periodo) => void; anios: number[]; hoy: string }) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const cerrar = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("mousedown", cerrar);
    document.addEventListener("keydown", cerrar);
    return () => {
      document.removeEventListener("mousedown", cerrar);
      document.removeEventListener("keydown", cerrar);
    };
  }, [abierto]);

  const sel = new Set(valor);
  const alternar = (ks: string[]) => {
    const todos = ks.every((k) => sel.has(k));
    const n = new Set(sel);
    for (const k of ks) if (todos) n.delete(k); else n.add(k);
    on([...n].sort());
  };
  const igual = (p: Periodo) => p.length === valor.length && p.every((k) => sel.has(k));

  return (
    <div className="relative" ref={ref}>
      <button type="button" className="select !w-auto min-w-52 text-left" onClick={() => setAbierto(!abierto)} aria-haspopup="dialog" aria-expanded={abierto}>
        <span className="text-ink-3">Periodo:</span> <b>{describirPeriodo(valor, hoy)}</b>
      </button>
      {abierto && (
        <div role="dialog" aria-label="Elegir periodo" className="absolute right-0 z-40 mt-1 card p-3 shadow-lg w-[min(92vw,560px)] space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {ATAJOS.map((a) => {
              const p = atajo(a.id, hoy);
              return (
                <button key={a.id} type="button" className={clsx("btn btn-sm", igual(p) && "btn-primary")} onClick={() => on(p)}>
                  {a.nombre}
                </button>
              );
            })}
          </div>
          <p className="text-[12px] text-ink-3">Clic en un año para elegirlo completo; clic en los meses para combinarlos (puedes elegir varios, de distintos años).</p>
          <div className="space-y-1.5">
            {anios.map((anio) => {
              const meses = mesesDeAnio(anio, hoy);
              const completo = meses.length > 0 && meses.every((k) => sel.has(k));
              const parcial = !completo && meses.some((k) => sel.has(k));
              return (
                <div key={anio} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => alternar(meses)}
                    className={clsx("btn btn-sm w-16 shrink-0", completo && "btn-primary", parcial && "!border-accent !text-accent")}
                    aria-pressed={completo}
                  >
                    {anio}
                  </button>
                  <div className="grid grid-cols-12 gap-1 flex-1">
                    {MESES_CORTO.map((m, k) => {
                      const clave = claveMes(anio, k);
                      const futuro = !meses.includes(clave);
                      const on_ = sel.has(clave);
                      return (
                        <button
                          key={clave}
                          type="button"
                          disabled={futuro}
                          onClick={() => alternar([clave])}
                          aria-pressed={on_}
                          className={clsx(
                            "rounded-md text-[12px] py-1 border",
                            on_ ? "bg-accent text-accent-text border-accent" : "border-line hover:border-ink-3",
                            futuro && "opacity-30 cursor-not-allowed hover:border-line",
                          )}
                        >
                          {m}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-ink-3 flex-1">{describirPeriodo(valor, hoy)}</span>
            <button type="button" className="btn btn-sm" onClick={() => on([])}>Limpiar</button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setAbierto(false)}>Listo</button>
          </div>
        </div>
      )}
    </div>
  );
}
