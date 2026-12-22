"use client";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { fechaCorta, fechaHora, plural } from "@/lib/formato";
import { ESTATUS_NOMBRE, ETAPA_NOMBRE, type Consolidacion, type Estatus, type Etapa } from "@/lib/tipos";
import { consolidarIntereses } from "./acciones";

export type InteresBreve = {
  id: string;
  ref_inicial: string;
  nombre: string;
  rme_nombre: string | null;
  pais: string | null;
  etapa: Etapa;
  estatus: Estatus;
  total_notices: number;
  fecha_inicio: string | null;
};

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const palabras = (s: string) =>
  new Set(
    sinAcentos(s)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !["the", "inc", "ltd", "llc", "group", "grupo", "co", "corp", "sa", "cv", "de", "and", "limited", "company"].includes(w)),
  );

const CAMPO: Record<string, string> = {
  pais: "país",
  sector: "sector",
  tipo_inversionista: "tipo de inversionista",
  rme: "RME",
  monto_usd: "monto",
  empleos: "empleos",
  descripcion_corta: "descripción corta",
  descripcion: "descripción",
  necesidades: "necesidades",
  ficha_url: "ficha",
  carpeta_url: "carpeta de Drive",
  proxima_fecha: "próxima fecha",
  prioridad_manual: "prioridad",
  pipe_registro: "PDE",
  plan_mexico: "Plan México",
  estados_destino: "estados",
  tipos_inversion: "tipos de inversión",
};

function resumenResultado(r: Consolidacion["resultado"]) {
  const partes = [
    r.notices ? plural(r.notices, "comunicación", "comunicaciones") : null,
    r.documentos ? plural(r.documentos, "documento", "documentos") : null,
    r.gestiones ? plural(r.gestiones, "gestión", "gestiones") : null,
    r.tareas ? plural(r.tareas, "tarea", "tareas") : null,
    r.personas ? plural(r.personas, "persona", "personas") : null,
    r.borradores ? plural(r.borradores, "borrador", "borradores") : null,
  ].filter(Boolean);
  const extra = [
    r.campos_llenados?.length ? `se llenaron: ${r.campos_llenados.map((c) => CAMPO[c] ?? c).join(", ")}` : null,
    r.etapa ? `etapa: ${ETAPA_NOMBRE[r.etapa.de as Etapa] ?? r.etapa.de} → ${ETAPA_NOMBRE[r.etapa.a as Etapa] ?? r.etapa.a}` : null,
    r.estatus ? `estatus: ${ESTATUS_NOMBRE[r.estatus.de as Estatus] ?? r.estatus.de} → ${ESTATUS_NOMBRE[r.estatus.a as Estatus] ?? r.estatus.a}` : null,
  ].filter(Boolean);
  return [partes.length ? `Se trajo ${partes.join(", ")}` : "No traía comunicaciones ni documentos nuevos", ...extra].join(" · ");
}

export function Consolidar({
  actual,
  otros,
  compartidos,
  historial,
  puedeEditar,
}: {
  actual: InteresBreve;
  otros: InteresBreve[];
  compartidos: string[]; // ids de intereses que comparten notices con este
  historial: Consolidacion[];
  puedeEditar: boolean;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState("");
  const [otroId, setOtroId] = useState<string | null>(null);
  const [conservar, setConservar] = useState<"actual" | "otro">("actual");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, start] = useTransition();

  const sugeridos = useMemo(() => {
    const mias = palabras(actual.nombre);
    return otros
      .map((o) => {
        const suyas = palabras(o.nombre);
        const comunes = [...mias].filter((w) => suyas.has(w)).length;
        const puntos = comunes / Math.max(1, Math.min(mias.size, suyas.size)) + (compartidos.includes(o.id) ? 0.6 : 0);
        return { o, puntos };
      })
      .filter((x) => x.puntos >= 0.5)
      .sort((a, b) => b.puntos - a.puntos)
      .slice(0, 5)
      .map((x) => x.o);
  }, [actual.nombre, otros, compartidos]);

  const encontrados = useMemo(() => {
    const t = sinAcentos(q.trim());
    if (!t) return [];
    return otros.filter((o) => sinAcentos(`${o.nombre} ${o.ref_inicial} ${o.rme_nombre ?? ""} ${o.pais ?? ""}`).includes(t)).slice(0, 12);
  }, [q, otros]);

  const otro = otros.find((o) => o.id === otroId) ?? null;
  const destino = conservar === "actual" ? actual : otro;
  const origen = conservar === "actual" ? otro : actual;

  if (!puedeEditar && !historial.length) return null;

  const opcion = (o: InteresBreve) => (
    <button
      key={o.id}
      type="button"
      onClick={() => {
        setOtroId(o.id);
        setConservar(o.total_notices > actual.total_notices ? "otro" : "actual");
        setError(null);
      }}
      className={clsx("w-full text-left px-2 py-1.5 rounded hover:bg-accent-soft", otroId === o.id && "bg-accent-soft")}
    >
      <div className="font-semibold text-[13px] leading-tight">{o.nombre}</div>
      <div className="text-[11.5px] text-ink-3">
        {o.ref_inicial} · {o.rme_nombre ?? "Sin RME"} · {ETAPA_NOMBRE[o.etapa]} · {plural(o.total_notices, "comunicación", "comunicaciones")}
        {compartidos.includes(o.id) && <span className="text-warn"> · comparte notices con este</span>}
      </div>
    </button>
  );

  const tarjeta = (o: InteresBreve, titulo: string, sigue: boolean) => (
    <label
      className={clsx(
        "block rounded-lg border p-3 cursor-pointer text-[12.5px]",
        sigue ? "border-accent bg-accent-soft/40" : "border-line bg-surface opacity-80",
      )}
    >
      <div className="flex items-center gap-2 mb-1">
        <input type="radio" name="conservar" checked={sigue} onChange={() => setConservar(o.id === actual.id ? "actual" : "otro")} />
        <span className="text-[11px] font-semibold uppercase tracking-wide">{sigue ? "Se conserva" : "Se absorbe y se borra"}</span>
        <span className="text-[11px] text-ink-3 ml-auto">{titulo}</span>
      </div>
      <div className="font-bold">{o.nombre}</div>
      <div className="text-ink-2">{o.ref_inicial} · {o.rme_nombre ?? "Sin RME"}</div>
      <div className="text-ink-3">
        {ETAPA_NOMBRE[o.etapa]} · {ESTATUS_NOMBRE[o.estatus]} · {plural(o.total_notices, "comunicación", "comunicaciones")} · desde {fechaCorta(o.fecha_inicio)}
      </div>
    </label>
  );

  return (
    <section className="card">
      <div className="p-4 flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[200px]">
          <h2 className="font-bold">Duplicados</h2>
          <p className="text-[12px] text-ink-3">Si esta empresa está registrada dos veces, consolida los dos intereses en uno.</p>
        </div>
        {puedeEditar && !abierto && (
          <button className="btn btn-sm" onClick={() => setAbierto(true)}>
            Consolidar con…
          </button>
        )}
      </div>

      {abierto && (
        <div className="px-4 pb-4 space-y-3">
          {sugeridos.length > 0 && (
            <div>
              <div className="text-[12px] text-ink-3 mb-1">Posibles duplicados</div>
              <div className="space-y-0.5">{sugeridos.map(opcion)}</div>
            </div>
          )}
          <div>
            <label className="label">Buscar el otro interés</label>
            <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, referencia, RME o país" />
            {encontrados.length > 0 && <div className="mt-1 space-y-0.5 max-h-64 overflow-auto">{encontrados.map(opcion)}</div>}
            {q.trim() && !encontrados.length && <p className="text-[12px] text-ink-3 mt-1">Sin resultados.</p>}
          </div>

          {otro && destino && origen && (
            <form
              className="space-y-3 border-t border-line pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!confirm(`Se pasará todo lo de «${origen.nombre}» (${origen.ref_inicial}) a «${destino.nombre}» (${destino.ref_inicial}) y se borrará ${origen.ref_inicial}. ¿Continuar?`)) return;
                start(async () => {
                  setError(null);
                  const r = await consolidarIntereses(destino.id, origen.id, motivo);
                  if (r.error) setError(r.error);
                  else if (destino.id !== actual.id) router.push(`/intereses/${destino.id}`);
                  else {
                    setAbierto(false);
                    setOtroId(null);
                    setMotivo("");
                    router.refresh();
                  }
                });
              }}
            >
              <div className="text-[12px] text-ink-3">¿Cuál se conserva? Se queda con su nombre y su referencia inicial.</div>
              <div className="grid sm:grid-cols-2 gap-2">
                {tarjeta(actual, "Este interés", conservar === "actual")}
                {tarjeta(otro, "El otro", conservar === "otro")}
              </div>
              <ul className="text-[12px] text-ink-2 list-disc pl-5 space-y-0.5">
                <li>Las comunicaciones, documentos, tareas, gestiones, personas, borradores e historial de etapas de {origen.ref_inicial} pasan a {destino.ref_inicial}, sin duplicar.</li>
                <li>Los datos de {destino.ref_inicial} se conservan; los campos vacíos se llenan con los de {origen.ref_inicial}, y estados y tipos de inversión se suman.</li>
                <li>La etapa queda en la más avanzada de las dos, y el estatus en Activo si alguno lo está.</li>
                <li>{origen.ref_inicial} se borra, pero queda un respaldo completo y una nota en este interés. El resumen ejecutivo se regenera.</li>
              </ul>
              <div>
                <label className="label">Motivo (opcional)</label>
                <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Se registró dos veces al fusionar el Excel" />
              </div>
              {error && <p className="text-bad text-[13px]">{error}</p>}
              <div className="flex gap-2">
                <button className="btn btn-primary btn-sm" disabled={pendiente}>
                  {pendiente ? "Consolidando…" : `Consolidar en ${destino.ref_inicial}`}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => { setAbierto(false); setOtroId(null); }}>
                  Cancelar
                </button>
              </div>
            </form>
          )}
          {!otro && (
            <button className="btn btn-sm" onClick={() => setAbierto(false)}>
              Cancelar
            </button>
          )}
        </div>
      )}

      {historial.length > 0 && (
        <ul className="px-4 pb-4 space-y-2 text-[12.5px]">
          {historial.map((c) => (
            <li key={c.id} className="border-l-2 border-line pl-3">
              <div>
                <b>{fechaHora(c.hecho_at)}</b>
                {c.team_members && <> · {c.team_members.nombre} ({c.team_members.iniciales})</>} consolidó aquí «{c.origen_nombre}» ({c.origen_ref}).
              </div>
              <div className="text-ink-3">{resumenResultado(c.resultado)}</div>
              {c.motivo && <div className="text-ink-2 italic">Motivo: {c.motivo}</div>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
