"use client";
import clsx from "clsx";
import { useRef, useState, useTransition } from "react";
import { fechaCorta, fechaHora, hoyISO } from "@/lib/formato";
import type { Miembro, Tarea } from "@/lib/tipos";
import { agregarTarea, cambiarTarea } from "./acciones";

export function Tareas({ interestId, tareas, equipo, puedeEditar }: { interestId: string; tareas: Tarea[]; equipo: Miembro[]; puedeEditar: boolean }) {
  const [pendiente, start] = useTransition();
  const [verHechas, setVerHechas] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const ini = new Map(equipo.map((m) => [m.id, m.iniciales]));
  const abiertas = tareas.filter((t) => t.estatus === "pendiente");
  const cerradas = tareas.filter((t) => t.estatus !== "pendiente");
  const hoy = hoyISO();

  return (
    <section className="card p-4">
      <div className="flex items-center">
        <h2 className="font-bold">Tareas ({abiertas.length})</h2>
        {cerradas.length > 0 && (
          <button className="ml-auto text-[12px] text-accent hover:underline" onClick={() => setVerHechas((v) => !v)}>
            {verHechas ? "Ocultar" : "Ver"} {cerradas.length} cerradas
          </button>
        )}
      </div>
      <ul className="mt-2 divide-y divide-line">
        {[...abiertas, ...(verHechas ? cerradas : [])].map((t) => (
          <li key={t.id} className="py-2 flex gap-2 items-start">
            <input
              type="checkbox"
              className="mt-1"
              checked={t.estatus === "hecha"}
              disabled={!puedeEditar || pendiente}
              onChange={(e) => start(() => cambiarTarea(t.id, e.target.checked ? "hecha" : "pendiente", interestId).then(() => {}))}
              aria-label="Marcar como hecha"
            />
            <div className={clsx("flex-1 text-[13px]", t.estatus !== "pendiente" && "line-through text-ink-3")}>
              {t.titulo}
              <div className="text-[11.5px] text-ink-3">
                {t.responsable_id ? ini.get(t.responsable_id) : "Sin responsable"}
                {t.fecha_limite && (
                  <span className={clsx(t.estatus === "pendiente" && t.fecha_limite < hoy && "text-bad font-semibold")}> · vence {fechaCorta(t.fecha_limite)}</span>
                )}
                {t.origen === "importada" ? " · importada de la hoja" : ` · creada ${fechaHora(t.created_at)}${t.origen === "sugerida" ? " (sugerida)" : ""}`}
                {t.completed_at && t.estatus !== "pendiente" && ` · cerrada ${fechaHora(t.completed_at)}`}
              </div>
            </div>
            {puedeEditar && t.estatus === "pendiente" && (
              <button className="text-[12px] text-ink-3 hover:text-bad" onClick={() => start(() => cambiarTarea(t.id, "cancelada", interestId).then(() => {}))}>
                Cancelar
              </button>
            )}
          </li>
        ))}
        {!abiertas.length && !verHechas && <li className="py-2 text-ink-3 text-[13px]">Sin tareas pendientes.</li>}
      </ul>
      {puedeEditar && (
        <form
          ref={formRef}
          className="mt-2 grid grid-cols-[1fr_auto_auto_auto] gap-1.5"
          action={(fd) =>
            start(async () => {
              const r = await agregarTarea(interestId, fd);
              if (r?.error) setError(r.error);
              else {
                setError(null);
                formRef.current?.reset();
              }
            })
          }
        >
          <input name="titulo" className="input" placeholder="Nueva tarea…" required />
          <select name="responsable_id" className="select !w-auto" aria-label="Responsable">
            {equipo.map((m) => <option key={m.id} value={m.id}>{m.iniciales}</option>)}
          </select>
          <input name="fecha_limite" type="date" className="input !w-auto" aria-label="Fecha límite" />
          <button className="btn btn-sm" disabled={pendiente}>Agregar</button>
          {error && <p className="text-bad text-[12px] col-span-4">{error}</p>}
        </form>
      )}
    </section>
  );
}
