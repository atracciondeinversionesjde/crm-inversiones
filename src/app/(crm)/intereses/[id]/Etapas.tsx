"use client";
import clsx from "clsx";
import { useState, useTransition } from "react";
import { colorEtapa } from "@/components/Chips";
import { fechaCorta, hoyISO } from "@/lib/formato";
import { ESTATUS_DESCRIPCION, ETAPA_CORTO, ETAPA_ORDEN, ETAPAS, type Etapa, type Estatus, type InterestSummary } from "@/lib/tipos";
import { cambiarEtapa, marcarAterrizada } from "./acciones";

const MOTIVOS = [
  "Sin respuesta de la RME o la empresa",
  "No es una inversión productiva",
  "Proyecto inviable",
  "La empresa eligió otro país",
  "Cambio de presupuesto o estrategia de la empresa",
  "Duplicado",
];

type Hist = {
  id: string;
  etapa_anterior: Etapa | null;
  etapa_nueva: Etapa | null;
  estatus_anterior: Estatus | null;
  estatus_nuevo: Estatus | null;
  motivo: string | null;
  changed_at: string;
  team_members: { iniciales: string } | null;
};

export function Etapas({
  interes: i,
  sugerida,
  historial,
  puedeEditar,
}: {
  interes: InterestSummary;
  sugerida: { etapa: Etapa; razon: string } | null;
  historial: Hist[];
  puedeEditar: boolean;
}) {
  const [pendiente, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [cierre, setCierre] = useState<Estatus | null>(null);
  const [motivo, setMotivo] = useState("");
  const [verHist, setVerHist] = useState(false);

  const ejecutar = (etapa: Etapa | null, estatus: Estatus | null, m: string | null) =>
    start(async () => {
      setError(null);
      const r = await cambiarEtapa(i.id, etapa, estatus, m);
      if (r?.error) setError(r.error);
      else {
        setCierre(null);
        setMotivo("");
      }
    });

  const moverA = (e: Etapa) => {
    if (!puedeEditar || e === i.etapa) return;
    const m = window.prompt(`Cambiar a «${ETAPA_CORTO[e]}». Motivo o evidencia (opcional):`, "");
    if (m === null) return;
    if (e === "aterrizado") {
      const monto = window.prompt("Monto aterrizado en dólares (deja vacío si aún no se conoce):", String(i.monto_aterrizado_usd ?? i.monto_usd ?? ""));
      if (monto === null) return;
      const fecha = window.prompt("Fecha del aterrizaje (AAAA-MM-DD):", i.fecha_aterrizaje ?? hoyISO());
      if (fecha === null) return;
      const n = Number(monto.replace(/[$,\s]/g, ""));
      start(async () => {
        setError(null);
        const r = await marcarAterrizada(i.id, monto.trim() && isFinite(n) ? n : null, /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null, m || null);
        if (r?.error) setError(r.error);
      });
      return;
    }
    ejecutar(e, null, m || null);
  };

  const actual = ETAPA_ORDEN[i.etapa];
  return (
    <div className="mt-4 space-y-3">
      <ol className="grid grid-cols-5 gap-1" aria-label="Etapas del investor journey">
        {ETAPAS.map((e, k) => {
          const hecho = k <= actual;
          return (
            <li key={e.id} className="relative group">
              <button
                type="button"
                aria-describedby={`etapa-ayuda-${e.id}`}
                disabled={!puedeEditar || pendiente}
                onClick={() => moverA(e.id)}
                className={clsx(
                  "w-full text-left rounded-md px-2 py-1.5 border text-[12px] font-semibold transition-colors",
                  k === actual ? "border-ink text-ink" : hecho ? "border-transparent text-ink-2" : "border-line text-ink-3",
                  puedeEditar && "hover:border-ink-3",
                  i.estatus !== "activo" && "opacity-60",
                )}
                style={{ background: hecho ? `color-mix(in srgb, ${colorEtapa(e.id)} ${k === actual ? 30 : 14}%, transparent)` : undefined }}
              >
                <span className="block text-[10.5px] font-normal text-ink-3">{k + 1}.</span>
                {e.corto}
              </button>
              <div
                id={`etapa-ayuda-${e.id}`}
                role="tooltip"
                className={clsx(
                  "pointer-events-none absolute z-40 top-full mt-1.5 w-72 card p-3 text-[12px] leading-snug shadow-xl hidden group-hover:block group-focus-within:block",
                  k >= 3 ? "right-0" : "left-0",
                )}
              >
                <div className="font-bold text-[12.5px]">{e.nombre}</div>
                <div className="mt-0.5">{e.descripcion}</div>
                <div className="mt-1.5 text-ink-2"><b>Cuándo:</b> {e.criterio}</div>
                <div className="mt-1 text-ink-3"><b>Automático:</b> {e.automatico}</div>
              </div>
            </li>
          );
        })}
      </ol>

      {sugerida && puedeEditar && (
        <div className="rounded-lg bg-info-soft text-info px-3 py-2 text-[13px] flex flex-wrap items-center gap-2">
          <span>
            <b>Sugerencia:</b> pasar a <b>{ETAPA_CORTO[sugerida.etapa]}</b>. {sugerida.razon}
          </span>
          <button
            className="btn btn-sm ml-auto"
            disabled={pendiente}
            onClick={() => (sugerida.etapa === "aterrizado" ? moverA("aterrizado") : ejecutar(sugerida.etapa, null, `Sugerencia automática: ${sugerida.razon}`))}
          >
            Aplicar
          </button>
        </div>
      )}

      {i.estatus !== "activo" && (
        <div className="rounded-lg bg-warn-soft text-warn px-3 py-2 text-[13px]">
          <b>{i.estatus === "dormido" ? "Dormido" : "Descartado"}.</b> {ESTATUS_DESCRIPCION[i.estatus]} {i.motivo_cierre && <>Motivo: {i.motivo_cierre}</>}
        </div>
      )}

      <div className="flex flex-wrap gap-2 items-center">
        {puedeEditar && i.estatus === "activo" && (
          <>
            <button className="btn btn-sm" onClick={() => setCierre("dormido")}>☾ Pasar a Dormido</button>
            <button className="btn btn-sm" onClick={() => setCierre("descartado")}>✕ Descartar</button>
          </>
        )}
        {puedeEditar && i.estatus !== "activo" && (
          <button className="btn btn-sm" disabled={pendiente} onClick={() => ejecutar(null, "activo", "Reactivado")}>↺ Reactivar</button>
        )}
        <button className="btn btn-sm ml-auto" onClick={() => setVerHist((v) => !v)}>
          {verHist ? "Ocultar" : "Ver"} historial de etapas ({historial.length})
        </button>
      </div>

      {cierre && (
        <div className="card p-3 space-y-2">
          <div className="text-[13px] font-semibold">{cierre === "dormido" ? "Pasar a Dormido" : "Descartar interés"}</div>
          <p className="text-[12.5px] text-ink-2">{ESTATUS_DESCRIPCION[cierre]}</p>
          <input className="input" list="motivos-cierre" placeholder="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <datalist id="motivos-cierre">{MOTIVOS.map((m) => <option key={m} value={m} />)}</datalist>
          <div className="flex gap-2">
            <button className="btn btn-primary btn-sm" disabled={pendiente || !motivo.trim()} onClick={() => ejecutar(null, cierre, motivo.trim())}>Confirmar</button>
            <button className="btn btn-sm" onClick={() => setCierre(null)}>Cancelar</button>
          </div>
        </div>
      )}

      {error && <p className="text-bad text-[13px]">{error}</p>}

      {verHist && (
        <ul className="text-[12.5px] divide-y divide-line">
          {historial.map((h) => (
            <li key={h.id} className="py-1.5 flex gap-3">
              <span className="text-ink-3 w-20 shrink-0">{fechaCorta(h.changed_at)}</span>
              <span>
                {h.etapa_anterior !== h.etapa_nueva && h.etapa_nueva && (
                  <>{h.etapa_anterior ? ETAPA_CORTO[h.etapa_anterior] : "—"} → <b>{ETAPA_CORTO[h.etapa_nueva]}</b> </>
                )}
                {h.estatus_anterior !== h.estatus_nuevo && <>({h.estatus_anterior} → <b>{h.estatus_nuevo}</b>) </>}
                {h.motivo && <span className="text-ink-2">· {h.motivo}</span>}
              </span>
              <span className="ml-auto text-ink-3">{h.team_members?.iniciales}</span>
            </li>
          ))}
          {!historial.length && <li className="py-1.5 text-ink-3">Sin cambios registrados desde la importación.</li>}
        </ul>
      )}
    </div>
  );
}
