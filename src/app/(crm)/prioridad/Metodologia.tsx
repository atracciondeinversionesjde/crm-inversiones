"use client";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { EtapaChip } from "@/components/Chips";
import { mdd } from "@/lib/formato";
import { PESOS_DESCRIPCION, PESOS_PREDETERMINADOS, puntaje, UMBRALES, type Pesos } from "@/lib/reglas";
import type { InterestSummary } from "@/lib/tipos";
import { enUniverso } from "@/lib/universo";
import { guardarPesos } from "./acciones";

export function Metodologia({ intereses, pesos, editable }: { intereses: InterestSummary[]; pesos: Pesos; editable: boolean }) {
  const [v, setV] = useState<Pesos>({ ...PESOS_PREDETERMINADOS, ...pesos });
  const [pend, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const cambiado = JSON.stringify(v) !== JSON.stringify({ ...PESOS_PREDETERMINADOS, ...pesos });

  const activos = useMemo(() => intereses.filter((i) => enUniverso(i, "seguimiento")), [intereses]);
  const rankingActual = useMemo(() => [...activos].sort((a, b) => puntaje(b, pesos).total - puntaje(a, pesos).total).map((i) => i.id), [activos, pesos]);
  const ranking = useMemo(
    () => activos.map((i) => ({ i, p: puntaje(i, v) })).sort((a, b) => b.p.total - a.p.total).slice(0, 15),
    [activos, v],
  );
  const ejemplo = v.monto_300 + v.etapa_acompanamiento + v.plan_mexico + v.turno_jde;

  return (
    <div className="space-y-5 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold">Cómo se prioriza</h1>
        <p className="text-ink-2 text-sm">Metodología del puntaje de prioridad de los intereses en seguimiento.</p>
      </div>

      <section className="card p-4 text-[13.5px] space-y-2 max-w-4xl">
        <p>
          Cada <b>interés de inversión activo que todavía no aterriza</b> recibe un puntaje: la suma de los puntos de los criterios que cumple. Con ese puntaje se ordenan la lista de
          intereses, el tablero y Mi semana. Las inversiones aterrizadas, dormidas y descartadas no tienen puntaje.
        </p>
        <p>
          El puntaje se calcula solo con datos objetivos del CRM: <b>monto estimado</b> (cuenta únicamente el rango que aplica), <b>etapa</b> del investor journey y
          <b> señales</b> de urgencia o de alineación. <b>La prioridad que marca el equipo a mano no cuenta.</b>
        </p>
        <p>
          Ejemplo con los pesos actuales: un interés de 300 MDD (+{v.monto_300}) en acompañamiento (+{v.etapa_acompanamiento}), alineado al Plan México (+{v.plan_mexico}) y cuya
          última comunicación espera respuesta de la JDE (+{v.turno_jde}) suma <b>{ejemplo}</b> puntos.
        </p>
        <p className="text-ink-3 text-[12.5px]">
          En la ficha de cada interés, al pasar el cursor por el puntaje, se ve exactamente de dónde sale cada punto.
          {editable ? " Como administrador puedes recalibrar los pesos: la vista previa de la derecha muestra cómo cambiaría el orden antes de guardar." : " Solo un administrador puede recalibrar los pesos."}
        </p>
      </section>

      <div className="grid lg:grid-cols-[1fr_1fr] gap-4 items-start">
        <section className="card p-4">
          <h2 className="font-bold mb-2">Pesos {editable ? "(editables)" : ""}</h2>
          <div className="space-y-4">
            {PESOS_DESCRIPCION.map((g) => (
              <div key={g.grupo}>
                <div className="text-[12px] font-semibold uppercase tracking-wide text-ink-3 mb-1">{g.grupo}</div>
                <div className="space-y-1">
                  {g.campos.map((c) => (
                    <label key={c.clave} className="flex items-center gap-2 text-[13px]">
                      {editable ? (
                        <input type="number" className="input !w-20 !py-0.5 num text-right" value={v[c.clave]} onChange={(e) => setV({ ...v, [c.clave]: Number(e.target.value) })} />
                      ) : (
                        <span className="num font-bold w-12 text-right">{v[c.clave] > 0 ? `+${v[c.clave]}` : v[c.clave]}</span>
                      )}
                      <span>{c.nombre}</span>
                      {editable && v[c.clave] !== PESOS_PREDETERMINADOS[c.clave] && <span className="text-[11px] text-ink-3">(original: {PESOS_PREDETERMINADOS[c.clave]})</span>}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="text-[11.5px] text-ink-3 mt-3">
            Umbrales: «sin novedades» se mide desde la última comunicación; «fecha próxima» = próximos {UMBRALES.fechaProximaDias} días; «frío» = más de {UMBRALES.dormidoDias} días.
          </p>
          {editable && (
            <div className="flex flex-wrap gap-2 mt-4 items-center">
              <button
                className="btn btn-primary btn-sm"
                disabled={pend || !cambiado}
                onClick={() => start(async () => { const r = await guardarPesos(v); setMsg("error" in r && r.error ? r.error : "Pesos guardados. Todo el CRM ya usa la nueva ponderación."); })}
              >
                Guardar pesos
              </button>
              <button className="btn btn-sm" onClick={() => setV({ ...PESOS_PREDETERMINADOS, ...pesos })} disabled={!cambiado}>Deshacer cambios</button>
              <button className="btn btn-sm" onClick={() => setV(PESOS_PREDETERMINADOS)}>Volver a los pesos originales</button>
              {msg && <span className="text-[12.5px] text-ink-2 w-full">{msg}</span>}
            </div>
          )}
        </section>

        <section className="card p-4">
          <h2 className="font-bold">{editable && cambiado ? "Vista previa con los pesos nuevos" : "Los 15 intereses con mayor prioridad"}</h2>
          <p className="text-[12px] text-ink-3 mb-2">{activos.length} intereses en seguimiento{editable && cambiado ? " · las flechas comparan con el orden actual" : ""}</p>
          <ol className="divide-y divide-line">
            {ranking.map(({ i, p }, k) => {
              const antes = rankingActual.indexOf(i.id);
              const delta = antes - k;
              return (
                <li key={i.id} className="py-1.5 flex items-center gap-2 text-[13px]" title={p.razones.map((r) => `${r.pts > 0 ? "+" : ""}${r.pts}  ${r.texto}`).join("\n")}>
                  <span className="w-5 text-right text-ink-3 num">{k + 1}</span>
                  <span className="num font-bold w-8 text-right text-accent">{p.total}</span>
                  <Link href={`/intereses/${i.id}`} className="font-semibold hover:underline truncate flex-1">{i.nombre}</Link>
                  <EtapaChip etapa={i.etapa} />
                  <span className="num text-[12px] w-16 text-right">{mdd(i.monto_usd, "s/monto")}</span>
                  {editable && cambiado && (
                    <span className={`num text-[11.5px] w-8 text-right ${delta > 0 ? "text-good" : delta < 0 ? "text-bad" : "text-ink-3"}`}>
                      {delta > 0 ? `▲${delta}` : delta < 0 ? `▼${-delta}` : "="}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
