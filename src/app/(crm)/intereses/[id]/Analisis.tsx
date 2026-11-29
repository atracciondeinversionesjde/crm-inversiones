"use client";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ETAPA_CORTO, ESTATUS_NOMBRE, TIPOS_ECO, type Etapa, type Estatus } from "@/lib/tipos";
import { agregarTarea, cambiarEtapa } from "./acciones";

type Paso = { accion: string; quien: string; tipo_eco: string; urgencia: "alta" | "media" | "baja" };
type Resultado = {
  situacion: string;
  etapa_sugerida: Etapa;
  estatus_sugerido: Estatus;
  justificacion: string;
  turno: string;
  siguientes_pasos: Paso[];
  datos_faltantes: string[];
  riesgos: string[];
  mensaje_whatsapp: string | null;
};

export function Analisis({ interestId, puedeEditar }: { interestId: string; puedeEditar: boolean }) {
  const [r, setR] = useState<Resultado | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aplicado, setAplicado] = useState<Record<string, boolean>>({});
  const [pend, start] = useTransition();
  const router = useRouter();

  async function analizar() {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch("/api/ia/analizar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ interestId }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setR(j);
      setAplicado({});
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCargando(false);
    }
  }

  const irABorrador = (tipo: string) => router.push(`/intereses/${interestId}?borrador=${tipo}`, { scroll: false });

  return (
    <section className="card p-4">
      <div className="flex items-center gap-2">
        <div>
          <h2 className="font-bold">Análisis y siguientes pasos</h2>
          <p className="text-[12px] text-ink-3">Claude revisa todo el expediente y sugiere etapa, estatus y acciones.</p>
        </div>
        <button className="btn btn-sm btn-primary ml-auto" onClick={analizar} disabled={cargando}>
          {cargando ? "Analizando…" : r ? "Volver a analizar" : "Analizar"}
        </button>
      </div>
      {error && <p className="text-bad text-[13px] mt-2">{error}</p>}
      {r && (
        <div className="mt-3 space-y-3 text-[13px]">
          <p>{r.situacion}</p>
          <div className="rounded-lg bg-info-soft text-info p-3">
            <div>
              Etapa sugerida: <b>{ETAPA_CORTO[r.etapa_sugerida]}</b> · Estatus sugerido: <b>{ESTATUS_NOMBRE[r.estatus_sugerido]}</b>
            </div>
            <div className="text-[12.5px] mt-1">{r.justificacion}</div>
            {puedeEditar && (
              <button
                className="btn btn-sm mt-2"
                disabled={pend || aplicado.etapa}
                onClick={() =>
                  start(async () => {
                    await cambiarEtapa(interestId, r.etapa_sugerida, r.estatus_sugerido, `Análisis IA: ${r.justificacion.slice(0, 300)}`);
                    setAplicado((a) => ({ ...a, etapa: true }));
                  })
                }
              >
                {aplicado.etapa ? "✓ Aplicado" : "Aplicar etapa y estatus"}
              </button>
            )}
          </div>
          <div>
            <div className="font-semibold mb-1">Siguientes pasos</div>
            <ol className="space-y-1.5">
              {r.siguientes_pasos.map((p, k) => (
                <li key={k} className="flex gap-2 items-start">
                  <span className={clsx("chip shrink-0", p.urgencia === "alta" && "!bg-accent-soft !text-accent")}>{p.urgencia}</span>
                  <span className="flex-1">
                    {p.accion} <span className="text-ink-3">— {p.quien}</span>
                  </span>
                  {puedeEditar && (
                    <span className="flex gap-1 shrink-0">
                      {TIPOS_ECO.some((t) => t.id === p.tipo_eco) && (
                        <button className="btn btn-sm" onClick={() => irABorrador(p.tipo_eco)}>Redactar</button>
                      )}
                      <button
                        className="btn btn-sm"
                        disabled={pend || aplicado[`t${k}`]}
                        onClick={() =>
                          start(async () => {
                            const fd = new FormData();
                            fd.set("titulo", p.accion);
                            fd.set("origen", "sugerida");
                            await agregarTarea(interestId, fd);
                            setAplicado((a) => ({ ...a, [`t${k}`]: true }));
                          })
                        }
                      >
                        {aplicado[`t${k}`] ? "✓" : "+ Tarea"}
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </div>
          {r.mensaje_whatsapp && (
            <div className="rounded-lg bg-surface-2 p-3">
              <div className="font-semibold mb-1">Mensaje sugerido para WhatsApp</div>
              <p className="whitespace-pre-line">{r.mensaje_whatsapp}</p>
              <button className="btn btn-sm mt-2" onClick={() => navigator.clipboard.writeText(r.mensaje_whatsapp!)}>Copiar</button>
            </div>
          )}
          {r.datos_faltantes.length > 0 && (
            <div><b>Datos que faltan:</b> {r.datos_faltantes.join(" · ")}</div>
          )}
          {r.riesgos.length > 0 && (
            <div><b>Riesgos:</b> {r.riesgos.join(" · ")}</div>
          )}
        </div>
      )}
    </section>
  );
}
