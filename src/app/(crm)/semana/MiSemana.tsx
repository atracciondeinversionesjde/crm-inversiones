"use client";
import clsx from "clsx";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { EtapaChip } from "@/components/Chips";
import { mdd } from "@/lib/formato";
import { SECCIONES_ACCION, type Accion, type TipoAccion } from "@/lib/reglas";
import type { Tarea } from "@/lib/tipos";
import { cambiarEtapa, cambiarTarea } from "../intereses/[id]/acciones";

type Briefing = { resumen: string; prioridades: { interes: string; por_que: string; accion: string }[]; alertas: string[] };

export function MiSemana({
  acciones,
  tareasPorId,
  iniciales,
  miembroId,
  nombre,
  puedeEditar,
}: {
  acciones: Accion[];
  tareasPorId: Record<string, Tarea>;
  iniciales: Record<string, string>;
  miembroId: string;
  nombre: string;
  puedeEditar: boolean;
}) {
  const [soloMias, setSoloMias] = useState(false);
  const [ocultas, setOcultas] = useState<Set<string>>(new Set());
  const [pend, start] = useTransition();
  const [b, setB] = useState<Briefing | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [abiertas, setAbiertas] = useState<Set<TipoAccion>>(new Set(["fecha_proxima", "recibido_sin_acuse", "responder", "gestion_sin_respuesta", "tarea"]));

  const visibles = useMemo(
    () =>
      acciones.filter((a) => {
        if (ocultas.has(a.clave)) return false;
        if (soloMias) {
          if (a.tareaId) return tareasPorId[a.tareaId]?.responsable_id === miembroId;
          return a.interes.responsable_id === miembroId;
        }
        return true;
      }),
    [acciones, ocultas, soloMias, tareasPorId, miembroId],
  );
  const porTipo = (t: TipoAccion) => visibles.filter((a) => a.tipo === t);
  const urgentes = visibles.filter((a) => ["fecha_proxima", "recibido_sin_acuse", "responder", "gestion_sin_respuesta"].includes(a.tipo)).length;

  async function generarPlan() {
    setCargando(true);
    setError(null);
    try {
      const r = await fetch("/api/ia/briefing", { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setB(j);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCargando(false);
    }
  }

  const ocultar = (clave: string) => setOcultas((s) => new Set(s).add(clave));
  const toggle = (t: TipoAccion) =>
    setAbiertas((s) => {
      const n = new Set(s);
      if (n.has(t)) n.delete(t);
      else n.add(t);
      return n;
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold">Hola, {nombre}</h1>
          <p className="text-ink-2 text-sm">
            {urgentes} acciones urgentes y {visibles.length - urgentes} de seguimiento, ordenadas por prioridad.
          </p>
        </div>
        <div className="ml-auto flex gap-2 items-center">
          <label className="text-[13px] text-ink-2 inline-flex items-center gap-1.5">
            <input type="checkbox" checked={soloMias} onChange={(e) => setSoloMias(e.target.checked)} /> Solo lo mío
          </label>
          <button className="btn btn-primary" onClick={generarPlan} disabled={cargando}>
            {cargando ? "Preparando plan…" : "✦ Plan de la semana con IA"}
          </button>
        </div>
      </div>

      {error && <p className="text-bad text-[13px]">{error}</p>}
      {b && (
        <section className="card p-4 border-accent">
          <div className="flex items-center">
            <h2 className="font-bold">Plan de la semana</h2>
            <button className="ml-auto text-[12px] text-ink-3 hover:underline" onClick={() => setB(null)}>Cerrar</button>
          </div>
          <p className="mt-2 text-[13.5px]">{b.resumen}</p>
          <ol className="mt-3 space-y-2 list-decimal ml-5 text-[13.5px]">
            {b.prioridades.map((p, k) => (
              <li key={k}>
                <b>{p.interes}:</b> {p.accion} <span className="text-ink-2">— {p.por_que}</span>
              </li>
            ))}
          </ol>
          {b.alertas.length > 0 && (
            <div className="mt-3 rounded-lg bg-warn-soft text-warn p-3 text-[13px]">
              <b>Alertas:</b>
              <ul className="list-disc ml-5">{b.alertas.map((a, k) => <li key={k}>{a}</li>)}</ul>
            </div>
          )}
        </section>
      )}

      {SECCIONES_ACCION.map((sec) => {
        const xs = porTipo(sec.tipo);
        if (!xs.length) return null;
        const abierta = abiertas.has(sec.tipo);
        return (
          <section key={sec.tipo} className="card">
            <button className="w-full text-left p-4 flex items-center gap-2" onClick={() => toggle(sec.tipo)} aria-expanded={abierta}>
              <span className="text-ink-3 w-4">{abierta ? "▾" : "▸"}</span>
              <h2 className="font-bold">{sec.nombre}</h2>
              <span className="chip">{xs.length}</span>
              <span className="text-[12px] text-ink-3 ml-2 hidden md:inline">{sec.ayuda}</span>
            </button>
            {abierta && (
              <ul className="divide-y divide-line border-t border-line">
                {xs.slice(0, 40).map((a) => (
                  <li key={a.clave} className="px-4 py-3 flex flex-wrap gap-x-4 gap-y-2 items-start">
                    <div className="flex-1 min-w-[260px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/intereses/${a.interes.id}`} className="font-semibold hover:underline">{a.interes.nombre}</Link>
                        <EtapaChip etapa={a.interes.etapa} />
                        <span className="text-[12px] text-ink-3">{a.interes.rme_nombre}</span>
                        {a.interes.monto_usd ? <span className="text-[12px] font-semibold num">{mdd(a.interes.monto_usd)}</span> : null}
                      </div>
                      <div className="text-[13px] mt-0.5">
                        <b className={clsx(a.tipo === "fecha_proxima" && "text-accent")}>{a.titulo}</b>
                        <span className="text-ink-2"> · {a.detalle}</span>
                      </div>
                      {a.tareaId && tareasPorId[a.tareaId]?.responsable_id && (
                        <div className="text-[11.5px] text-ink-3">Responsable: {iniciales[tareasPorId[a.tareaId].responsable_id!]}</div>
                      )}
                    </div>
                    {puedeEditar && (
                      <div className="flex flex-wrap gap-1.5">
                        {a.borrador && (
                          <Link className="btn btn-sm btn-primary" href={`/intereses/${a.interes.id}?borrador=${a.borrador}`}>Redactar notice</Link>
                        )}
                        {a.tareaId && (
                          <button className="btn btn-sm" disabled={pend} onClick={() => start(async () => { await cambiarTarea(a.tareaId!, "hecha", a.interes.id); ocultar(a.clave); })}>
                            ✓ Hecha
                          </button>
                        )}
                        {(a.tipo === "proponer_dormido" || a.tipo === "proponer_descartar") && (
                          <button
                            className="btn btn-sm"
                            disabled={pend}
                            onClick={() => {
                              const est = a.tipo === "proponer_dormido" ? "dormido" : "descartado";
                              const motivo = window.prompt(`Motivo para marcar como ${est}:`, `Sin novedades en ${a.interes.dias_sin_novedad} días`);
                              if (!motivo) return;
                              start(async () => { await cambiarEtapa(a.interes.id, null, est, motivo); ocultar(a.clave); });
                            }}
                          >
                            {a.tipo === "proponer_dormido" ? "☾ Dormido" : "✕ Descartar"}
                          </button>
                        )}
                        <button className="btn btn-sm" onClick={() => ocultar(a.clave)} title="Ocultar por ahora">Después</button>
                      </div>
                    )}
                  </li>
                ))}
                {xs.length > 40 && <li className="px-4 py-2 text-[12.5px] text-ink-3">Y {xs.length - 40} más…</li>}
              </ul>
            )}
          </section>
        );
      })}
      {!visibles.length && <div className="card p-6 text-center text-ink-3">Todo al día: no hay acciones pendientes.</div>}
    </div>
  );
}
