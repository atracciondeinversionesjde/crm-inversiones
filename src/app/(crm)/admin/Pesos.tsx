"use client";
import { useState, useTransition } from "react";
import { PESOS_DESCRIPCION, PESOS_PREDETERMINADOS, type Pesos } from "@/lib/reglas";
import { guardarPesos } from "./acciones";

export function EditorPesos({ pesos }: { pesos: Pesos }) {
  const [v, setV] = useState<Pesos>(pesos);
  const [pend, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <section className="card p-4" id="prioridad">
      <h2 className="font-bold">Prioridad calculada: cómo funciona</h2>
      <div className="text-[13px] text-ink-2 mt-1 space-y-1.5 max-w-3xl">
        <p>
          Cada interés <b>en seguimiento</b> recibe un puntaje que suma puntos por lo que lo hace importante o urgente. Con él se ordenan la lista de intereses, el
          tablero y Mi semana. Las inversiones aterrizadas, dormidas y descartadas no tienen puntaje.
        </p>
        <p>
          Suma: <b>monto</b> (solo el rango que aplica) + <b>prioridad que marca el equipo</b> + <b>etapa</b> + las <b>señales</b> que apliquen. En la ficha de cada interés,
          al pasar el cursor por el puntaje, se ve el desglose exacto.
        </p>
        <p>Ejemplo con los pesos de abajo: un interés de 300 MDD (+{v.monto_300}), prioridad Alta (+{v.prioridad_alta}), en acompañamiento (+{v.etapa_acompanamiento}), alineado al Plan México (+{v.plan_mexico}) y que espera nuestra respuesta (+{v.turno_jde}) suma <b>{v.monto_300 + v.prioridad_alta + v.etapa_acompanamiento + v.plan_mexico + v.turno_jde}</b> puntos.</p>
      </div>
      <div className="grid md:grid-cols-2 gap-4 mt-4">
        {PESOS_DESCRIPCION.map((g) => (
          <div key={g.grupo}>
            <div className="text-[12px] font-semibold uppercase tracking-wide text-ink-3 mb-1">{g.grupo}</div>
            <div className="space-y-1">
              {g.campos.map((c) => (
                <label key={c.clave} className="flex items-center gap-2 text-[13px]">
                  <input
                    type="number"
                    className="input !w-20 !py-0.5 num text-right"
                    value={v[c.clave]}
                    onChange={(e) => setV({ ...v, [c.clave]: Number(e.target.value) })}
                  />
                  <span>{c.nombre}</span>
                  {v[c.clave] !== PESOS_PREDETERMINADOS[c.clave] && <span className="text-[11px] text-ink-3">(predeterminado: {PESOS_PREDETERMINADOS[c.clave]})</span>}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-2 mt-4 items-center">
        <button
          className="btn btn-primary btn-sm"
          disabled={pend}
          onClick={() => start(async () => { const r = await guardarPesos(v); setMsg("error" in r && r.error ? r.error : "Pesos guardados: la prioridad ya se recalculó."); })}
        >
          Guardar pesos
        </button>
        <button className="btn btn-sm" onClick={() => setV(PESOS_PREDETERMINADOS)}>Restablecer predeterminados</button>
        {msg && <span className="text-[12.5px] text-ink-2">{msg}</span>}
      </div>
    </section>
  );
}
