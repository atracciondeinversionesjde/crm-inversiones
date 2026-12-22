"use client";
import clsx from "clsx";
import { useState, useTransition } from "react";
import { diasEntre, fechaCorta, hoyISO } from "@/lib/formato";
import { UMBRALES } from "@/lib/reglas";
import { GESTION_NOMBRE, HITO_NOMBRE, type EstatusGestion, type Gestion, type Hito } from "@/lib/tipos";
import { agregarGestion, cambiarGestion } from "./acciones";

export type ResultadoGestion = { id: string; numero: string; fecha: string | null; remitente: string | null; resumen: string | null; hito: Hito | null };

export function Gestiones({
  interestId,
  gestiones,
  resultados,
  actores,
  puedeEditar,
}: {
  interestId: string;
  gestiones: Gestion[];
  resultados: Record<string, ResultadoGestion[]>;
  actores: { id: string; nombre: string; tipo: string }[];
  puedeEditar: boolean;
}) {
  const [pendiente, start] = useTransition();
  const [form, setForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hoy = hoyISO();
  const noRme = actores.filter((a) => !["embajada", "consulado", "oficina"].includes(a.tipo));
  const abiertas = gestiones.filter((g) => g.estatus === "enviada" || g.estatus === "pendiente").length;

  return (
    <section className="card p-4">
      <div className="flex items-center">
        <div>
          <h2 className="font-bold">Gestiones de vinculación ({abiertas} abiertas)</h2>
          <p className="text-[12px] text-ink-3">Solicitudes a dependencias, SEDECOs, cámaras y áreas de la Cancillería</p>
        </div>
        {puedeEditar && <button className="btn btn-sm ml-auto" onClick={() => setForm((v) => !v)}>+ Gestión</button>}
      </div>

      {form && (
        <form
          className="mt-3 grid grid-cols-2 gap-2 p-3 rounded-lg bg-surface-2"
          action={(fd) =>
            start(async () => {
              const r = await agregarGestion(interestId, fd);
              if (r?.error) setError(r.error);
              else {
                setError(null);
                setForm(false);
              }
            })
          }
        >
          <div className="col-span-2">
            <label className="label">Actor</label>
            <input name="actor" className="input" list="lista-actores" placeholder="DGCP, AMSDE, SE, SEDECO Puebla, CANIETI…" required />
            <datalist id="lista-actores">{noRme.map((a) => <option key={a.id} value={a.nombre} />)}</datalist>
          </div>
          <div className="col-span-2">
            <label className="label">Qué se solicitó</label>
            <textarea name="descripcion" className="textarea" rows={2} />
          </div>
          <div>
            <label className="label">Fecha de envío</label>
            <input name="fecha_envio" type="date" className="input" defaultValue={hoy} />
          </div>
          <div>
            <label className="label">Estatus</label>
            <select name="estatus" className="select" defaultValue="enviada">
              <option value="pendiente">Por enviar</option>
              <option value="enviada">Enviada</option>
            </select>
          </div>
          {error && <p className="text-bad text-[12px] col-span-2">{error}</p>}
          <div className="col-span-2 flex gap-2">
            <button className="btn btn-primary btn-sm" disabled={pendiente}>Guardar</button>
            <button type="button" className="btn btn-sm" onClick={() => setForm(false)}>Cancelar</button>
          </div>
        </form>
      )}

      <ul className="mt-2 divide-y divide-line">
        {gestiones.map((g) => {
          const dias = g.fecha_envio ? diasEntre(g.fecha_envio, hoy) : null;
          const atrasada = g.estatus === "enviada" && dias != null && dias > UMBRALES.gestionSinRespuestaDias;
          return (
            <li key={g.id} className="py-2 text-[13px]">
              <div className="flex items-center gap-2 flex-wrap">
                <b>{g.actor}</b>
                <span className="text-[12px] text-ink-3">{fechaCorta(g.fecha_envio)}</span>
                <span className={clsx("chip", atrasada && "!bg-warn-soft !text-warn", (g.estatus === "respondida" || g.estatus === "atendida") && "!bg-good-soft !text-good")}>
                  {GESTION_NOMBRE[g.estatus]}
                  {g.estatus === "enviada" && dias != null && ` · ${dias} d`}
                </span>
                {puedeEditar && (
                  <select
                    className="select !w-auto !py-0.5 !text-[12px] ml-auto"
                    value={g.estatus}
                    disabled={pendiente}
                    onChange={(e) => start(() => cambiarGestion(g.id, interestId, e.target.value as EstatusGestion).then(() => {}))}
                    aria-label="Cambiar estatus"
                  >
                    {Object.entries(GESTION_NOMBRE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                )}
              </div>
              {g.descripcion && <p className="text-ink-2 text-[12.5px] line-clamp-3 mt-0.5">{g.descripcion}</p>}
              {(resultados[g.id] ?? []).length > 0 && (
                <ul className="mt-1 ml-1 border-l-2 border-good/40 pl-2 space-y-0.5">
                  {resultados[g.id].map((r) => (
                    <li key={r.id} className="text-[12px]">
                      <span className="text-good font-semibold">{r.hito ? `★ ${HITO_NOMBRE[r.hito]}` : "Resultado"}</span>
                      <span className="text-ink-3"> · {fechaCorta(r.fecha)} · {r.remitente ?? r.numero}</span>
                      {r.resumen && <span className="text-ink-2"> — {r.resumen.length > 140 ? r.resumen.slice(0, 137) + "…" : r.resumen}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
        {!gestiones.length && <li className="py-2 text-ink-3">Sin gestiones registradas.</li>}
      </ul>
    </section>
  );
}
