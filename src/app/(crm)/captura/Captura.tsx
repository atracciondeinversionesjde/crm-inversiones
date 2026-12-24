"use client";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { fechaCorta, mdd } from "@/lib/formato";
import { CANAL_NOMBRE, ETAPA_NOMBRE, ETAPAS, HITOS, MOTIVOS_RECHAZO_PDE, type Etapa, type Estatus } from "@/lib/tipos";
import { aplicarCaptura, descartarCaptura, reintentarCorreo, type NoticeAplicar } from "./acciones";
import type { SenalPDE } from "@/lib/pde";

type Candidato = { id: string; ref_inicial: string; nombre: string; razon: string; fuerza: number };
type Existente = { numero: string; noticeId: string; intereses: string[] };
type NoticeExt = Omit<NoticeAplicar, "incluir" | "existenteId"> & { empresas: string[] };
type Ext = {
  resumen_general: string;
  notices: NoticeExt[];
  interes: {
    nombre: string | null; pais: string | null; sector: string | null; tipo_inversionista: string | null; tipos_inversion: string[];
    monto_usd: number | null; empleos: number | null; estados_destino: string[]; descripcion_corta: string | null; necesidades: string | null;
    plan_mexico: boolean | null; rme: string | null; proxima_fecha: string | null; proxima_fecha_motivo: string | null;
  };
  coincidencia: { ref_inicial: string | null; confianza: string; razon: string };
  intereses_adicionales: string[];
  etapa_sugerida: Etapa | null;
  estatus_sugerido: Estatus | null;
  justificacion_etapa: string | null;
  tareas_sugeridas: { titulo: string; detalle: string | null }[];
  gestiones: { actor: string; descripcion: string; estatus: string }[];
  notas: string | null;
  es_tema_inversion?: boolean;
  personas?: { nombre: string; organizacion: string | null; cargo: string | null; correo: string | null; telefono: string | null }[];
  anexos_de_notice?: number | null;
};
type Pendiente = { id: string; origen: string; texto: string | null; archivos: { path: string; nombre: string; tipo: string }[]; extraccion: (Ext & { candidatos: Candidato[]; existentes: Existente[] }) | null; created_at: string; remitente_correo: string | null; estatus?: string; error?: string | null; automatico?: boolean; resultado?: { razon?: string; pde?: SenalPDE | null } | null };
type Reciente = {
  id: string;
  created_at: string;
  remitente_correo: string | null;
  interest_id: string | null;
  resultado: {
    nombre?: string; creado?: boolean; noticesNuevos?: string[]; noticesYaExistian?: string[]; anexos?: number;
    camposActualizados?: string[]; pde?: string | null; etapa?: { de: Etapa; a: Etapa } | null; etapaSugerida?: Etapa | null; reactivado?: boolean; personas?: number; tareas?: number; gestiones?: number; tambien_menciona?: string[];
  } | null;
};

const ACEPTA = "application/pdf,image/png,image/jpeg,image/webp,text/plain,.eml,.txt";

export function Captura({ intereses, bandeja, recientes, interesInicial }: { intereses: { id: string; ref_inicial: string; nombre: string }[]; bandeja: Pendiente[]; recientes: Reciente[]; interesInicial: string | null }) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [archivos, setArchivos] = useState<File[]>([]);
  const [interesPista, setInteresPista] = useState(interesInicial ?? "");
  const [fase, setFase] = useState<"captura" | "procesando" | "revision">("captura");
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<{ inboxId: string; ext: Ext; candidatos: Candidato[]; existentes: Existente[]; archivos: Pendiente["archivos"]; senalPDE?: SenalPDE | null } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [reintentando, setReintentando] = useState<string | null>(null);

  async function procesar() {
    setError(null);
    setFase("procesando");
    try {
      const sb = supabaseBrowser();
      const lote = crypto.randomUUID();
      const subidos: Pendiente["archivos"] = [];
      for (const f of archivos) {
        const limpio = f.name.normalize("NFD").replace(/[^\w.\-]+/g, "_");
        const path = `capturas/${lote}/${limpio}`;
        const tipo = f.type || (f.name.endsWith(".eml") ? "message/rfc822" : "text/plain");
        const { error } = await sb.storage.from("adjuntos").upload(path, f, { contentType: tipo });
        if (error) throw new Error(`No se pudo subir ${f.name}: ${error.message}`);
        subidos.push({ path, nombre: f.name, tipo });
      }
      const r = await fetch("/api/ia/extraer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto, archivos: subidos, interestId: interesPista || null }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setRes({ inboxId: j.inboxId, ext: j.extraccion, candidatos: j.candidatos, existentes: j.existentes, archivos: subidos });
      setFase("revision");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setFase("captura");
    }
  }

  const abrirPendiente = (p: Pendiente) => {
    if (!p.extraccion) return;
    const { candidatos, existentes, ...ext } = p.extraccion;
    setRes({ inboxId: p.id, ext, candidatos, existentes, archivos: p.archivos, senalPDE: p.resultado?.pde ?? null });
    setFase("revision");
  };

  if (fase === "revision" && res)
    return (
      <Revision
        {...res}
        intereses={intereses}
        onCancelar={() => { setFase("captura"); setRes(null); }}
        onListo={(id) => router.push(`/intereses/${id}`)}
      />
    );

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-5 items-start">
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold">Capturar</h1>
          <p className="text-ink-2 text-sm">
            Pega el texto de un correo, describe una llamada o sube el PDF del notice con sus anexos o capturas de WhatsApp. Claude identifica si es un interés nuevo o uno existente, y tú revisas antes de guardar.
          </p>
        </div>
        <div className="card p-4 space-y-3">
          <div>
            <label className="label" htmlFor="texto">Texto (correo, mensaje o descripción)</label>
            <textarea id="texto" className="textarea" rows={10} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Pega aquí el correo completo, incluida la línea «Ref.:», o describe la conversación…" />
          </div>
          <div
            className={clsx("rounded-lg border-2 border-dashed p-5 text-center cursor-pointer transition-colors", arrastrando ? "border-accent bg-accent-soft" : "border-line hover:border-ink-3")}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
            onDragLeave={() => setArrastrando(false)}
            onDrop={(e) => { e.preventDefault(); setArrastrando(false); setArchivos((a) => [...a, ...Array.from(e.dataTransfer.files)]); }}
          >
            <div className="font-semibold">Arrastra PDFs o imágenes aquí, o haz clic para elegir</div>
            <div className="text-[12px] text-ink-3">PDF del correo con anexos · capturas de WhatsApp (PNG/JPG) · archivos .eml o .txt</div>
            <input ref={inputRef} type="file" multiple accept={ACEPTA} className="hidden" onChange={(e) => setArchivos((a) => [...a, ...Array.from(e.target.files ?? [])])} />
          </div>
          {archivos.length > 0 && (
            <ul className="text-[13px] space-y-1">
              {archivos.map((f, k) => (
                <li key={k} className="flex items-center gap-2">
                  <span className="chip">{f.type.includes("pdf") ? "PDF" : f.type.startsWith("image") ? "Imagen" : "Texto"}</span>
                  {f.name} <span className="text-ink-3">({Math.round(f.size / 1024)} KB)</span>
                  <button className="text-ink-3 hover:text-bad ml-auto" onClick={() => setArchivos((a) => a.filter((_, j) => j !== k))}>Quitar</button>
                </li>
              ))}
            </ul>
          )}
          <div>
            <label className="label" htmlFor="pista">¿Ya sabes a qué interés pertenece? (opcional)</label>
            <select id="pista" className="select" value={interesPista} onChange={(e) => setInteresPista(e.target.value)}>
              <option value="">Que lo identifique el sistema</option>
              {intereses.map((i) => <option key={i.id} value={i.id}>{i.nombre} ({i.ref_inicial})</option>)}
            </select>
          </div>
          {error && <p className="text-bad text-[13px]">{error}</p>}
          <button className="btn btn-primary w-full justify-center" disabled={fase === "procesando" || (!texto.trim() && !archivos.length)} onClick={procesar}>
            {fase === "procesando" ? "Leyendo y extrayendo… (puede tardar un minuto)" : "Procesar"}
          </button>
        </div>
      </div>

      <div className="space-y-4">
      <aside className="card p-4">
        <h2 className="font-bold">Bandeja por revisar ({bandeja.length})</h2>
        <p className="text-[12px] text-ink-3 mb-2">Capturas que esperan confirmación y correos reenviados en los que el sistema tuvo dudas.</p>
        <ul className="divide-y divide-line">
          {bandeja.map((p) => (
            <li key={p.id} className="py-2 text-[13px]">
              <button className="text-left hover:underline font-semibold" onClick={() => abrirPendiente(p)} disabled={!p.extraccion}>
                {p.extraccion?.interes?.nombre ?? p.extraccion?.notices?.[0]?.numero ?? (p.texto ?? "Captura").split("\n")[0].slice(0, 60)}
              </button>
              <div className="text-[12px] text-ink-3">
                {fechaCorta(p.created_at)} · {p.origen}
                {p.remitente_correo && ` · de ${p.remitente_correo}`}
              </div>
              <div className="text-[12px] text-ink-2 line-clamp-2">{p.extraccion?.resumen_general}</div>
              {p.automatico && p.resultado?.razon && <div className="text-[12px] text-warn">Para revisar: {p.resultado.razon}</div>}
              {p.estatus === "error" && (
                <div className="text-[12px] text-bad">
                  No se pudo procesar: {p.error}.{" "}
                  {p.origen === "correo" ? (
                    <button
                      className="underline font-semibold disabled:no-underline disabled:opacity-70"
                      disabled={reintentando === p.id}
                      onClick={async () => {
                        setReintentando(p.id);
                        const r = await reintentarCorreo(p.id);
                        setReintentando(null);
                        if ("error" in r) alert(`No se pudo: ${r.error}`);
                        router.refresh();
                      }}
                    >
                      {reintentando === p.id ? "Reintentando… (hasta un minuto)" : "Reintentar"}
                    </button>
                  ) : (
                    <button className="underline" onClick={() => setTexto(p.texto ?? "")}>Cargar el texto para reintentar</button>
                  )}
                </div>
              )}
              <button className="text-[12px] text-ink-3 hover:text-bad" onClick={() => descartarCaptura(p.id).then(() => router.refresh())}>Descartar</button>
            </li>
          ))}
          {!bandeja.length && <li className="py-2 text-ink-3 text-[13px]">Nada pendiente.</li>}
        </ul>
      </aside>

      <aside className="card p-4">
        <h2 className="font-bold">Aplicados automáticamente</h2>
        <p className="text-[12px] text-ink-3 mb-2">Correos reenviados al CRM que se registraron solos.</p>
        <ul className="divide-y divide-line">
          {recientes.map((r) => {
            const x = r.resultado ?? {};
            const partes = [
              x.creado ? "Interés nuevo" : null,
              x.noticesNuevos?.length ? `${x.noticesNuevos.length} notice(s) nuevo(s): ${x.noticesNuevos.join(", ")}` : null,
              x.anexos ? `${x.anexos} anexo(s)` : null,
              x.etapa ? `etapa ${ETAPA_NOMBRE[x.etapa.de] ?? x.etapa.de} → ${ETAPA_NOMBRE[x.etapa.a] ?? x.etapa.a}` : null,
              x.reactivado ? "reactivado" : null,
              x.personas ? `${x.personas} persona(s) clave` : null,
              x.camposActualizados?.length ? `datos: ${x.camposActualizados.join(", ")}` : null,
              x.tareas ? `${x.tareas} tarea(s)` : null,
              x.gestiones ? `${x.gestiones} gestión(es)` : null,
              x.pde ?? null,
              !x.noticesNuevos?.length && !x.creado ? "sin novedades (ya estaba registrado)" : null,
            ].filter(Boolean);
            return (
              <li key={r.id} className="py-2 text-[13px]">
                {r.interest_id ? <a href={`/intereses/${r.interest_id}`} className="font-semibold hover:underline">{x.nombre ?? "Interés"}</a> : <b>{x.nombre}</b>}
                <div className="text-[12px] text-ink-3">{fechaCorta(r.created_at)}{r.remitente_correo && ` · de ${r.remitente_correo}`}</div>
                <div className="text-[12px] text-ink-2">{partes.join(" · ")}</div>
                {x.etapaSugerida === "aterrizado" && (
                  <div className="text-[12px] text-good font-semibold">El correo indica que la inversión se concretó: confírmalo en la ficha.</div>
                )}
                {x.tambien_menciona && x.tambien_menciona.length > 0 && (
                  <div className="text-[12px] text-warn">También menciona: {x.tambien_menciona.join(", ")}. Captúralos por separado si son intereses distintos.</div>
                )}
              </li>
            );
          })}
          {!recientes.length && <li className="py-2 text-ink-3 text-[13px]">Todavía no hay correos aplicados.</li>}
        </ul>
      </aside>
      </div>
    </div>
  );
}

function Revision({
  inboxId, ext, candidatos, existentes, archivos, intereses, onCancelar, onListo, senalPDE,
}: {
  inboxId: string; ext: Ext; candidatos: Candidato[]; existentes: Existente[]; archivos: Pendiente["archivos"]; senalPDE?: SenalPDE | null;
  intereses: { id: string; ref_inicial: string; nombre: string }[]; onCancelar: () => void; onListo: (id: string) => void;
}) {
  const mejor = candidatos[0];
  const [modo, setModo] = useState<"existente" | "nuevo">(mejor && mejor.fuerza >= 8 ? "existente" : "nuevo");
  const [interestId, setInterestId] = useState(mejor?.id ?? "");
  const primeraEntrante = ext.notices.find((n) => n.direccion === "entrante") ?? ext.notices[0];
  const [refNueva, setRefNueva] = useState(primeraEntrante?.numero ?? "");
  const [datos, setDatos] = useState(ext.interes);
  const [actualizar, setActualizar] = useState(true);
  const [notices, setNotices] = useState<NoticeAplicar[]>(
    ext.notices.map((n) => {
      const ex = existentes.find((e) => e.numero.replace(/\s/g, "").toUpperCase() === n.numero.replace(/\s/g, "").toUpperCase());
      return { ...n, incluir: true, existenteId: ex?.noticeId ?? null };
    }),
  );
  const [aplicarEtapa, setAplicarEtapa] = useState(!!ext.etapa_sugerida);
  const [etapa, setEtapa] = useState<Etapa>(ext.etapa_sugerida ?? "identificado");
  const [estatus, setEstatus] = useState<Estatus>(ext.estatus_sugerido ?? "activo");
  const [tareas, setTareas] = useState(ext.tareas_sugeridas.map((t) => ({ titulo: t.titulo, incluir: true })));
  const [gestiones, setGestiones] = useState(ext.gestiones.map((g) => ({ ...g, incluir: true })));
  const [pdeEstado, setPdeEstado] = useState<"" | "preaprobado" | "rechazado">(senalPDE?.tipo === "aprobado" ? "preaprobado" : senalPDE?.tipo === "rechazado" ? "rechazado" : "");
  const [pdeMotivo, setPdeMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pend, start] = useTransition();

  const setN = (k: number, c: Partial<NoticeAplicar>) => setNotices((ns) => ns.map((n, j) => (j === k ? { ...n, ...c } : n)));
  const D = <K extends keyof Ext["interes"]>(k: K, v: Ext["interes"][K]) => setDatos((d) => ({ ...d, [k]: v }));

  function guardar() {
    setError(null);
    if (pdeEstado === "rechazado" && !pdeMotivo.trim()) return setError("Indica el motivo del rechazo en el PDE.");
    start(async () => {
      const r = await aplicarCaptura({
        inboxId,
        destino: modo === "existente" ? { modo, interestId } : { modo, ref_inicial: refNueva },
        datos,
        actualizarDatos: modo === "nuevo" || actualizar,
        notices,
        etapa: aplicarEtapa ? { etapa, estatus, motivo: `Captura: ${ext.justificacion_etapa ?? ""}`.slice(0, 400) } : null,
        tareas: tareas.filter((t) => t.incluir).map((t) => t.titulo),
        gestiones: gestiones.filter((g) => g.incluir).map((g) => ({ actor: g.actor, descripcion: g.descripcion, estatus: g.estatus })),
        archivos,
        anexosDe: ext.anexos_de_notice ?? null,
        personas: ext.personas ?? [],
        pde: pdeEstado ? { estado: pdeEstado, motivo: pdeEstado === "rechazado" ? pdeMotivo.trim() : senalPDE?.tipo === "aprobado" ? `Aprobado para el PDE por ${senalPDE.autor} («${senalPDE.frase}»)` : senalPDE ? `Confirmado en Capturar («${senalPDE.frase}»)` : "Confirmado en Capturar" } : null,
      });
      if ("error" in r) setError(r.error);
      else onListo(r.interestId);
    });
  }

  return (
    <div className="space-y-4 max-w-5xl">
      <div className="flex items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold">Revisar captura</h1>
          <p className="text-ink-2 text-sm">{ext.resumen_general}</p>
        </div>
        <button className="btn ml-auto" onClick={onCancelar}>Volver</button>
      </div>
      {ext.notas && <div className="rounded-lg bg-warn-soft text-warn p-3 text-[13px]"><b>Para verificar:</b> {ext.notas}</div>}
      {ext.intereses_adicionales.length > 0 && (
        <div className="rounded-lg bg-info-soft text-info p-3 text-[13px]">
          Este material también menciona: <b>{ext.intereses_adicionales.join(", ")}</b>. Puedes procesarlo de nuevo indicando cada empresa para registrarlas por separado.
        </div>
      )}

      <section className="card p-4 space-y-3">
        <h2 className="font-bold">1. ¿A qué interés pertenece?</h2>
        <div className="flex gap-4 text-[13.5px]">
          <label className="inline-flex items-center gap-2"><input type="radio" checked={modo === "existente"} onChange={() => setModo("existente")} /> Interés existente</label>
          <label className="inline-flex items-center gap-2"><input type="radio" checked={modo === "nuevo"} onChange={() => setModo("nuevo")} /> Nuevo interés</label>
        </div>
        {modo === "existente" ? (
          <>
            {candidatos.length > 0 && (
              <ul className="space-y-1">
                {candidatos.map((c) => (
                  <li key={c.id}>
                    <label className="flex items-start gap-2 text-[13px] cursor-pointer">
                      <input type="radio" name="cand" checked={interestId === c.id} onChange={() => setInterestId(c.id)} className="mt-1" />
                      <span><b>{c.nombre}</b> ({c.ref_inicial}) <span className="text-ink-3">— {c.razon}</span></span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <select className="select" value={interestId} onChange={(e) => setInterestId(e.target.value)}>
              <option value="">Elegir otro interés…</option>
              {intereses.map((i) => <option key={i.id} value={i.id}>{i.nombre} ({i.ref_inicial})</option>)}
            </select>
            <label className="text-[13px] inline-flex items-center gap-2">
              <input type="checkbox" checked={actualizar} onChange={(e) => setActualizar(e.target.checked)} /> Actualizar los datos del interés con lo extraído (solo los campos con valor)
            </label>
          </>
        ) : (
          <div>
            <label className="label">Referencia del notice inicial (será el ID del interés)</label>
            <input className="input" value={refNueva} onChange={(e) => setRefNueva(e.target.value)} />
          </div>
        )}
      </section>

      {(modo === "nuevo" || actualizar) && (
        <section className="card p-4">
          <h2 className="font-bold mb-2">2. Datos del interés</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <Campo l="Inversionista" v={datos.nombre} on={(v) => D("nombre", v)} />
            <Campo l="RME" v={datos.rme} on={(v) => D("rme", v)} />
            <Campo l="País" v={datos.pais} on={(v) => D("pais", v)} />
            <Campo l="Sector" v={datos.sector} on={(v) => D("sector", v)} />
            <Campo l="Tipo de inversionista" v={datos.tipo_inversionista} on={(v) => D("tipo_inversionista", v)} />
            <Campo l="Tipo de inversión" v={datos.tipos_inversion.join(", ")} on={(v) => D("tipos_inversion", v.split(",").map((s) => s.trim()).filter(Boolean))} />
            <Campo l={`Monto USD ${datos.monto_usd ? `(${mdd(datos.monto_usd)})` : ""}`} v={datos.monto_usd?.toString() ?? ""} on={(v) => D("monto_usd", v ? Number(v.replace(/[$,]/g, "")) : null)} />
            <Campo l="Empleos" v={datos.empleos?.toString() ?? ""} on={(v) => D("empleos", v ? Number(v) : null)} />
            <Campo l="Estados de interés" v={datos.estados_destino.join(", ")} on={(v) => D("estados_destino", v.split(",").map((s) => s.trim()).filter(Boolean))} />
            <Campo l="Próxima fecha" t="date" v={datos.proxima_fecha} on={(v) => D("proxima_fecha", v || null)} />
            <Campo l="Motivo de la fecha" v={datos.proxima_fecha_motivo} on={(v) => D("proxima_fecha_motivo", v)} />
            <label className="text-[13px] inline-flex items-center gap-2 mt-5">
              <input type="checkbox" checked={!!datos.plan_mexico} onChange={(e) => D("plan_mexico", e.target.checked)} /> Plan México
            </label>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="label">Descripción estratégica</label>
              <textarea className="textarea" rows={2} value={datos.descripcion_corta ?? ""} onChange={(e) => D("descripcion_corta", e.target.value)} />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="label">Necesidades</label>
              <textarea className="textarea" rows={2} value={datos.necesidades ?? ""} onChange={(e) => D("necesidades", e.target.value)} />
            </div>
          </div>
        </section>
      )}

      <section className="card p-4">
        <h2 className="font-bold mb-2">3. Comunicaciones a registrar ({notices.filter((n) => n.incluir).length})</h2>
        <div className="space-y-3">
          {notices.map((n, k) => (
            <div key={k} className={clsx("rounded-lg border border-line p-3", !n.incluir && "opacity-50")}>
              <div className="flex flex-wrap gap-2 items-center">
                <input type="checkbox" checked={n.incluir} onChange={(e) => setN(k, { incluir: e.target.checked })} aria-label="Incluir" />
                <input className="input !w-48 font-semibold" value={n.numero} onChange={(e) => setN(k, { numero: e.target.value })} />
                <input className="input !w-40" type="date" value={n.fecha ?? ""} onChange={(e) => setN(k, { fecha: e.target.value })} />
                <select className="select !w-auto" value={n.canal} onChange={(e) => setN(k, { canal: e.target.value })}>
                  {Object.entries(CANAL_NOMBRE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <select className="select !w-auto" value={n.direccion} onChange={(e) => setN(k, { direccion: e.target.value })}>
                  <option value="entrante">Recibido por la JDE</option>
                  <option value="saliente">Enviado por la JDE</option>
                  <option value="terceros">Entre terceros</option>
                  <option value="interno">Nota interna</option>
                </select>
                {n.direccion === "entrante" && (
                  <label className="inline-flex items-center gap-1 text-[12.5px]" title="Solo informa: no aparecerá en «Toca responder»">
                    <input type="checkbox" checked={!!n.sin_accion} onChange={(e) => setN(k, { sin_accion: e.target.checked })} /> No requiere acción de la JDE
                  </label>
                )}
                <select className="select !w-auto" value={n.hito ?? ""} onChange={(e) => setN(k, { hito: e.target.value || null })} aria-label="Logro">
                  <option value="">Sin logro</option>
                  {HITOS.map((h) => <option key={h.id} value={h.id}>★ {h.nombre}</option>)}
                </select>
                {n.existenteId && <span className="chip !bg-info-soft !text-info">Ya registrado: solo se ligará</span>}
              </div>
              <div className="grid sm:grid-cols-2 gap-2 mt-2">
                <Campo l="Remitente" v={n.remitente} on={(v) => setN(k, { remitente: v })} />
                <Campo l="Destinatarios" v={n.destinatarios} on={(v) => setN(k, { destinatarios: v })} />
              </div>
              <textarea className="textarea mt-2" rows={3} value={n.resumen} onChange={(e) => setN(k, { resumen: e.target.value })} />
              {(n.refs.length > 0 || n.origen_gestion) && (
                <div className="text-[12px] text-ink-3 mt-1">
                  {n.refs.length > 0 && <>Ref.: {n.refs.join("; ")}</>}
                  {n.origen_gestion && <> · Resultado de la gestión: {n.origen_gestion}</>}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className={clsx("card p-4 space-y-2", senalPDE && "!border-accent/60")}>
        <h2 className="font-bold">Estado en el PDE</h2>
        {senalPDE && (
          <p className="text-[13px]">
            {senalPDE.tipo === "aprobado" ? "La nota del correo indica que se aprobó para el PDE" : senalPDE.tipo === "rechazado" ? "La nota del correo indica que se rechazó en el PDE" : "La nota del correo menciona el PDE, pero no queda claro si se aprueba"}:{" "}
            <i>«{senalPDE.frase}»</i> <span className="text-ink-3">({senalPDE.autor})</span>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <select className="select !w-auto" value={pdeEstado} onChange={(e) => setPdeEstado(e.target.value as typeof pdeEstado)}>
            <option value="">Sin cambio en el PDE</option>
            <option value="preaprobado">Marcar como pre-aprobado para el PDE</option>
            <option value="rechazado">Marcar como rechazado en el PDE</option>
          </select>
          {pdeEstado === "rechazado" && (
            <>
              <input className="input !w-80" list="motivos-pde-captura" placeholder="Motivo del rechazo (obligatorio)" value={pdeMotivo} onChange={(e) => setPdeMotivo(e.target.value)} />
              <datalist id="motivos-pde-captura">{MOTIVOS_RECHAZO_PDE.map((m) => <option key={m} value={m} />)}</datalist>
            </>
          )}
          <span className="text-ink-3 text-[12px]">Si el interés ya aterrizó, se aplica a la inversión aterrizada.</span>
        </div>
      </section>

      <section className="card p-4 space-y-3">
        <h2 className="font-bold">4. Etapa, tareas y gestiones</h2>
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={aplicarEtapa} onChange={(e) => setAplicarEtapa(e.target.checked)} /> Actualizar etapa a</label>
          <select className="select !w-auto" value={etapa} onChange={(e) => setEtapa(e.target.value as Etapa)}>
            {ETAPAS.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          </select>
          <select className="select !w-auto" value={estatus} onChange={(e) => setEstatus(e.target.value as Estatus)}>
            <option value="activo">Activo</option><option value="dormido">Dormido</option><option value="descartado">Descartado</option>
          </select>
          {ext.etapa_sugerida && <span className="text-ink-3">Sugerida: {ETAPA_NOMBRE[ext.etapa_sugerida]}. {ext.justificacion_etapa}</span>}
        </div>
        {tareas.length > 0 && (
          <div>
            <div className="font-semibold text-[13px] mb-1">Tareas sugeridas</div>
            {tareas.map((t, k) => (
              <label key={k} className="flex gap-2 items-start text-[13px]">
                <input type="checkbox" className="mt-1" checked={t.incluir} onChange={(e) => setTareas((ts) => ts.map((x, j) => (j === k ? { ...x, incluir: e.target.checked } : x)))} />
                <input className="input" value={t.titulo} onChange={(e) => setTareas((ts) => ts.map((x, j) => (j === k ? { ...x, titulo: e.target.value } : x)))} />
              </label>
            ))}
          </div>
        )}
        {gestiones.length > 0 && (
          <div>
            <div className="font-semibold text-[13px] mb-1">Gestiones detectadas</div>
            {gestiones.map((g, k) => (
              <label key={k} className="flex gap-2 items-start text-[13px]">
                <input type="checkbox" className="mt-1" checked={g.incluir} onChange={(e) => setGestiones((gs) => gs.map((x, j) => (j === k ? { ...x, incluir: e.target.checked } : x)))} />
                <span><b>{g.actor}</b> ({g.estatus}): {g.descripcion}</span>
              </label>
            ))}
          </div>
        )}
      </section>

      {error && <p className="text-bad text-[13px]">{error}</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={pend || (modo === "existente" && !interestId)} onClick={guardar}>
          {pend ? "Guardando…" : "Confirmar y guardar"}
        </button>
        <button className="btn" onClick={onCancelar}>Cancelar</button>
      </div>
    </div>
  );
}

function Campo({ l, v, on, t = "text" }: { l: string; v: string | null | undefined; on: (v: string) => void; t?: string }) {
  return (
    <div>
      <label className="label">{l}</label>
      <input className="input" type={t} value={v ?? ""} onChange={(e) => on(e.target.value)} />
    </div>
  );
}
