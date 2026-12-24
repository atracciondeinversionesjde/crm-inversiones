"use client";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fechaCorta } from "@/lib/formato";
import { MOTIVOS_RECHAZO_PDE, PDE_ESTADOS, PIPE_NOMBRE, RECONOCIMIENTO_NOMBRE, RECONOCIMIENTOS, type InterestSummary, type Reconocimiento } from "@/lib/tipos";
import { reconocimientoDe } from "@/lib/universo";
import { cambiarPDE } from "./acciones";

export type MovimientoPDE = {
  id: string;
  via: "interes" | "aterrizada";
  de: string | null;
  a: string;
  motivo: string | null;
  edicion: string | null;
  inbox_item_id: string | null;
  created_at: string;
  team_members: { iniciales: string } | null;
};

const nombreEstado = (via: string, e: string | null) => (e ? (via === "interes" ? PIPE_NOMBRE[e] : RECONOCIMIENTO_NOMBRE[e as Reconocimiento]) ?? e : "—");
const tono = (e: string) =>
  e === "aprobado" || e === "registrado_pde" ? "!bg-good-soft !text-good" : e === "preaprobado" ? "!bg-accent-soft !text-accent" : e === "rechazado" ? "!bg-bad-soft !text-bad" : e === "carta" ? "!bg-warn-soft !text-warn" : "";

/** Estado del interés y de la inversión aterrizada en el PDE, editable desde la ficha, con su historial. */
export function EstadoPDE({ i, movimientos, puedeEditar }: { i: InterestSummary; movimientos: MovimientoPDE[]; puedeEditar: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const aterrizada = i.etapa === "aterrizado";
  const recon = reconocimientoDe(i);
  const dias = i.pde_desde ? Math.max(0, Math.round((new Date().getTime() - new Date(i.pde_desde).getTime()) / 86400000)) : null;
  const detalle = (e: string) =>
    e === "preaprobado" && dias !== null ? ` · hace ${dias} ${dias === 1 ? "día" : "días"}` : (e === "aprobado" || e === "registrado_pde") && i.pde_edicion ? ` · ${i.pde_edicion}` : "";
  return (
    <>
      <button type="button" onClick={() => setAbierto(!abierto)} className={clsx("chip hover:underline", tono(i.pipe_registro))} title={`Plan de Diplomacia Económica (interés)${i.pde_motivo && i.pipe_registro === "rechazado" ? ` · Motivo: ${i.pde_motivo}` : ""} · clic para ver o cambiar`}>
        PDE: {PIPE_NOMBRE[i.pipe_registro] ?? i.pipe_registro}
        {!aterrizada && detalle(i.pipe_registro)}
      </button>
      {aterrizada && (
        <button type="button" onClick={() => setAbierto(!abierto)} className={clsx("chip hover:underline", tono(recon))} title={`Reconocimiento de la inversión aterrizada en el PDE (requiere carta de la empresa o de la SEDECO)${i.pde_motivo && recon === "rechazado" ? ` · Motivo: ${i.pde_motivo}` : ""} · clic para ver o cambiar`}>
          {RECONOCIMIENTO_NOMBRE[recon as Reconocimiento]}
          {detalle(recon)}
        </button>
      )}
      {aterrizada && i.origen_registro === "interes" && (recon === "sin_carta" || recon === "rechazado") && (
        <span className="chip !bg-warn-soft !text-warn" title="La RME lo reportó como interés y la inversión se concretó, pero sin carta de reconocimiento de la empresa o de la SEDECO no se registra como inversión aterrizada en el PDE ni cuenta como logro en el tablero.">
          Fue interés{i.pipe_registro === "aprobado" ? " registrado en el PDE" : ""}; aterrizó sin carta
        </span>
      )}
      {abierto && (
        <div className="basis-full card p-3 mt-1 space-y-3 text-[13px]">
          <div className="grid md:grid-cols-2 gap-3">
            <Cambiar via="interes" titulo="Interés de inversión en el PDE" actual={i.pipe_registro} opciones={PDE_ESTADOS} id={i.id} puedeEditar={puedeEditar} motivoActual={i.pipe_registro === "rechazado" ? i.pde_motivo : null} />
            {aterrizada && (
              <Cambiar via="aterrizada" titulo="Inversión aterrizada en el PDE" actual={recon} opciones={RECONOCIMIENTOS} id={i.id} puedeEditar={puedeEditar} motivoActual={recon === "rechazado" ? i.pde_motivo : null} />
            )}
          </div>
          <div>
            <div className="font-semibold text-[12px] text-ink-3 mb-1">Historial en el PDE</div>
            {movimientos.length ? (
              <ul className="space-y-0.5">
                {movimientos.map((m) => (
                  <li key={m.id} className="text-[12.5px]">
                    <span className="text-ink-3">{fechaCorta(m.created_at.slice(0, 10))} · {m.team_members?.iniciales ?? "CRM"} ·</span>{" "}
                    {m.via === "aterrizada" ? "Aterrizada" : "Interés"}: {nombreEstado(m.via, m.de)} → <b>{nombreEstado(m.via, m.a)}</b>
                    {m.edicion && <> · {m.edicion}</>}
                    {m.motivo && <span className="text-ink-2"> · {m.motivo}</span>}
                    {m.inbox_item_id && <span className="text-ink-3"> · por correo</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-3 text-[12.5px]">Sin cambios registrados todavía.</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Cambiar({
  via, titulo, actual, opciones, id, puedeEditar, motivoActual,
}: {
  via: "interes" | "aterrizada"; titulo: string; actual: string; opciones: { id: string; nombre: string; ayuda: string }[]; id: string; puedeEditar: boolean; motivoActual: string | null;
}) {
  const router = useRouter();
  const [estado, setEstado] = useState(actual);
  const [motivo, setMotivo] = useState(motivoActual ?? "");
  const [edicion, setEdicion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, start] = useTransition();
  const registrado = estado === "aprobado" || estado === "registrado_pde";
  return (
    <div className="space-y-1.5">
      <div className="font-semibold">{titulo}</div>
      <select className="select" value={estado} disabled={!puedeEditar} onChange={(e) => setEstado(e.target.value)}>
        {opciones.map((o) => <option key={o.id} value={o.id} title={o.ayuda}>{o.nombre}</option>)}
      </select>
      <p className="text-[12px] text-ink-3">{opciones.find((o) => o.id === estado)?.ayuda}</p>
      {estado === "rechazado" && (
        <>
          <input className="input" list={`motivos-${via}`} placeholder="Motivo del rechazo (obligatorio)" value={motivo} onChange={(e) => setMotivo(e.target.value)} disabled={!puedeEditar} />
          <datalist id={`motivos-${via}`}>{MOTIVOS_RECHAZO_PDE.map((m) => <option key={m} value={m} />)}</datalist>
        </>
      )}
      {registrado && estado !== actual && (
        <input className="input" placeholder="Edición del PDE (p. ej. «PDE ene–feb 2027»), opcional" value={edicion} onChange={(e) => setEdicion(e.target.value)} />
      )}
      {estado !== "rechazado" && estado !== actual && !registrado && (
        <input className="input" placeholder="Nota del cambio (opcional)" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      )}
      {puedeEditar && (estado !== actual || (estado === "rechazado" && motivo !== (motivoActual ?? ""))) && (
        <button
          className="btn btn-sm btn-primary"
          disabled={pendiente}
          onClick={() =>
            start(async () => {
              const r = await cambiarPDE(id, via, estado, motivo || null, edicion || null);
              if ("error" in r && r.error) return setError(r.error);
              setError(null);
              router.refresh();
            })
          }
        >
          {pendiente ? "Guardando…" : "Guardar"}
        </button>
      )}
      {error && <p className="text-bad text-[12px]">{error}</p>}
    </div>
  );
}
