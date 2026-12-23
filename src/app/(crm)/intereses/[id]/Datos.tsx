"use client";
import { useState, useTransition } from "react";
import { mdd } from "@/lib/formato";
import { PRIORIDAD_NOMBRE, type InterestSummary, type Miembro, RECONOCIMIENTOS } from "@/lib/tipos";
import { actualizarDatos } from "./acciones";

export function Datos({
  interes: i,
  equipo,
  actores,
  puedeEditar,
}: {
  interes: InterestSummary;
  equipo: Miembro[];
  actores: { id: string; nombre: string; tipo: string }[];
  puedeEditar: boolean;
}) {
  const [editando, setEditando] = useState(false);
  const [pendiente, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const rmes = actores.filter((a) => ["embajada", "consulado", "oficina"].includes(a.tipo));

  if (!editando)
    return (
      <section className="card p-4">
        <div className="flex items-center">
          <h2 className="font-bold">Datos del interés</h2>
          {puedeEditar && <button className="btn btn-sm ml-auto" onClick={() => setEditando(true)}>Editar</button>}
        </div>
        {msg && <p className="text-good text-[12.5px] mt-1">{msg}</p>}
        <dl className="mt-2 grid grid-cols-[140px_1fr] gap-x-3 gap-y-1.5 text-[13px]">
          <dt className="text-ink-3">Tipo de inversionista</dt><dd>{i.tipo_inversionista ?? "—"}</dd>
          <dt className="text-ink-3">Tipo de inversión</dt><dd>{i.tipos_inversion.join(", ") || "—"}</dd>
          <dt className="text-ink-3">Origen</dt><dd>{i.origen_registro === "aterrizaje" ? "No reportada como interés (se registró ya aterrizada)" : "Reportada como interés por la RME"}</dd>
          <dt className="text-ink-3">Monto estimado</dt><dd>{mdd(i.monto_usd, "Sin estimar")}</dd>
          {(i.etapa === "aterrizado" || i.monto_aterrizado_usd) && (<><dt className="text-ink-3">Monto aterrizado</dt><dd>{mdd(i.monto_aterrizado_usd, "Por confirmar")}{i.fecha_aterrizaje ? ` · ${i.fecha_aterrizaje.split("-").reverse().join("/")}` : ""}</dd></>)}
          <dt className="text-ink-3">Empleos</dt><dd>{i.empleos ?? "—"}</dd>
          <dt className="text-ink-3">Estados de interés</dt><dd>{i.estados_destino.join(", ") || "—"}</dd>
          <dt className="text-ink-3">Responsable</dt><dd>{i.responsable_iniciales ?? "—"}</dd>
          <dt className="text-ink-3">Necesidades</dt><dd className="whitespace-pre-line">{i.necesidades ?? "—"}</dd>
          <dt className="text-ink-3">Descripción</dt><dd className="whitespace-pre-line text-ink-2">{i.descripcion ?? "—"}</dd>
          <dt className="text-ink-3">Notas internas</dt><dd className="whitespace-pre-line">{i.notas_internas ?? "—"}</dd>
          {i.pipeable && (<><dt className="text-ink-3">Nota PDE</dt><dd>{i.pipeable}</dd></>)}
        </dl>
      </section>
    );


  return (
    <section className="card p-4">
      <h2 className="font-bold mb-2">Editar datos</h2>
      <form
        className="grid grid-cols-2 gap-2"
        action={(fd) =>
          start(async () => {
            const r = await actualizarDatos(i.id, fd);
            if (r?.error) setMsg(r.error);
            else {
              setMsg("Cambios guardados.");
              setEditando(false);
            }
          })
        }
      >
        <div className="col-span-2"><Campo n="nombre" l="Inversionista" v={i.nombre} /></div>
        <div>
          <label className="label">RME</label>
          <select name="rme_id" className="select" defaultValue={i.rme_id ?? ""}>
            <option value="">—</option>
            {rmes.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
          </select>
        </div>
        <Campo n="pais" l="País de origen" v={i.pais} />
        <Campo n="sector" l="Sector(es)" v={i.sector} ph="Separados por coma" />
        <Campo n="tipo_inversionista" l="Tipo de inversionista" v={i.tipo_inversionista} />
        <Campo n="tipos_inversion" l="Tipo de inversión" v={i.tipos_inversion.join(", ")} ph="Nueva inversión, Expansión…" />
        <Campo n="monto_usd" l="Monto estimado (USD)" v={i.monto_usd} ph="25000000" />
        <Campo n="monto_aterrizado_usd" l="Monto aterrizado (USD)" v={i.monto_aterrizado_usd} ph="Solo si ya aterrizó" />
        <Campo n="fecha_aterrizaje" l="Fecha de aterrizaje" v={i.fecha_aterrizaje} t="date" />
        <div>
          <label className="label">Origen del registro</label>
          <select name="origen_registro" className="select" defaultValue={i.origen_registro}>
            <option value="interes">Interés reportado por la RME</option>
            <option value="aterrizaje">Reportada directamente como aterrizada</option>
          </select>
        </div>
        <Campo n="empleos" l="Empleos" v={i.empleos} t="number" />
        <Campo n="estados_destino" l="Estados de interés" v={i.estados_destino.join(", ")} ph="Tamaulipas, Guanajuato" />
        <div>
          <label className="label">Prioridad del equipo (no cuenta en el puntaje)</label>
          <select name="prioridad_manual" className="select" defaultValue={i.prioridad_manual ?? ""}>
            <option value="">—</option>
            {Object.entries(PRIORIDAD_NOMBRE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Registro en el PDE</label>
          <select name="pipe_registro" className="select" defaultValue={i.pipe_registro}>
            <option value="no_registrado">No registrado</option>
            <option value="aprobado">Aprobado</option>
            <option value="rechazado">Rechazado</option>
          </select>
        </div>
        {i.etapa === "aterrizado" && (
          <div>
            <label className="label">Reconocimiento de la inversión aterrizada</label>
            <select name="reconocimiento" className="select" defaultValue={i.reconocimiento ?? "sin_carta"}>
              {RECONOCIMIENTOS.map((r) => <option key={r.id} value={r.id} title={r.ayuda}>{r.nombre}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="label">Responsable</label>
          <select name="responsable_id" className="select" defaultValue={i.responsable_id ?? ""}>
            <option value="">—</option>
            {equipo.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
          </select>
        </div>
        <label className="text-[13px] inline-flex items-center gap-2 mt-5">
          <input type="checkbox" name="plan_mexico" defaultChecked={i.plan_mexico} /> Alineado al Plan México
        </label>
        <Campo n="proxima_fecha" l="Próxima fecha relevante" v={i.proxima_fecha} t="date" />
        <Campo n="proxima_fecha_motivo" l="¿Qué ocurre ese día?" v={i.proxima_fecha_motivo} ph="Visita de la delegación a CDMX" />
        <div className="col-span-2">
          <label className="label">Descripción estratégica (corta)</label>
          <textarea name="descripcion_corta" className="textarea" rows={2} defaultValue={i.descripcion_corta ?? ""} />
        </div>
        <div className="col-span-2">
          <label className="label">Descripción larga</label>
          <textarea name="descripcion" className="textarea" rows={4} defaultValue={i.descripcion ?? ""} />
        </div>
        <div className="col-span-2">
          <label className="label">Necesidades / requerimientos</label>
          <textarea name="necesidades" className="textarea" rows={3} defaultValue={i.necesidades ?? ""} />
        </div>
        <Campo n="ficha_url" l="Enlace a ficha de inversión" v={i.ficha_url} />
        <Campo n="carpeta_url" l="Enlace a carpeta" v={i.carpeta_url} />
        <div className="col-span-2">
          <label className="label">Notas internas</label>
          <textarea name="notas_internas" className="textarea" rows={2} defaultValue={i.notas_internas ?? ""} />
        </div>
        {msg && <p className="text-bad text-[12.5px] col-span-2">{msg}</p>}
        <div className="col-span-2 flex gap-2">
          <button className="btn btn-primary btn-sm" disabled={pendiente}>{pendiente ? "Guardando…" : "Guardar"}</button>
          <button type="button" className="btn btn-sm" onClick={() => setEditando(false)}>Cancelar</button>
        </div>
      </form>
    </section>
  );
}

function Campo({ n, l, v, t = "text", ph }: { n: string; l: string; v?: string | number | null; t?: string; ph?: string }) {
  return (
    <div>
      <label className="label" htmlFor={n}>{l}</label>
      <input id={n} name={n} type={t} className="input" defaultValue={v ?? ""} placeholder={ph} />
    </div>
  );
}
