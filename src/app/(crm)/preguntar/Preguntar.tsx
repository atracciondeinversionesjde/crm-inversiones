"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { EtapaChip } from "@/components/Chips";
import { normalizarPregunta, parecidas, type Consulta } from "@/lib/consultas";
import { fechaHora } from "@/lib/formato";
import type { Etapa, Estatus } from "@/lib/tipos";
import { borrarConsulta } from "./acciones";

type Fila = { id: string; nombre: string; ref_inicial: string; etapa: Etapa; estatus: Estatus; origen_registro: string };
type Miembro = { id: string; iniciales: string; nombre: string };

const EJEMPLOS = [
  "¿Qué ha pasado con VinFast?",
  "¿Cuánto monto traemos en intereses de inversión en seguimiento?",
  "¿Cuánta inversión hemos aterrizado y cuánto vino de intereses reportados?",
  "¿Qué intereses tienen gestiones con la SENER sin respuesta?",
  "¿Qué intereses hay en Tamaulipas y en qué etapa van?",
];
const POR_PAGINA = 30;

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Deja la consulta abierta en la URL (?c=…) para poder compartirla o volver a ella. */
function marcarUrl(id: string | null) {
  const url = id ? `/preguntar?c=${id}` : "/preguntar";
  window.history.replaceState(null, "", url);
}

export function Preguntar({
  intereses,
  historialInicial,
  miembros,
  yo,
  esAdmin,
  inicial,
  consultaInicial,
}: {
  intereses: Fila[];
  historialInicial: Consulta[];
  miembros: Miembro[];
  yo: string;
  esAdmin: boolean;
  inicial: string;
  consultaInicial: string;
}) {
  const [q, setQ] = useState(inicial);
  const [historial, setHistorial] = useState(historialInicial);
  const [actual, setActual] = useState<Consulta | null>(() => historialInicial.find((c) => c.id === consultaInicial) ?? null);
  const [recienHecha, setRecienHecha] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState("");
  const [soloMias, setSoloMias] = useState(false);
  const [mostrar, setMostrar] = useState(POR_PAGINA);
  const yaPregunto = useRef("");
  const arriba = useRef<HTMLDivElement>(null);

  const quien = (id: string | null) => miembros.find((m) => m.id === id);

  function abrir(c: Consulta) {
    setActual(c);
    setRecienHecha(false);
    setError(null);
    setQ(c.pregunta);
    marcarUrl(c.id);
    arriba.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function preguntar(texto = q, forzar = false) {
    if (!texto.trim()) return;
    // Si ya se hizo exactamente esta pregunta, se muestra la respuesta guardada sin gastar otra consulta a la IA.
    if (!forzar) {
      const igual = historial.find((c) => c.pregunta_norm === normalizarPregunta(texto));
      if (igual) return abrir(igual);
    }
    setCargando(true);
    setError(null);
    setActual(null);
    try {
      const res = await fetch("/api/ia/preguntar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pregunta: texto }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      const c: Consulta = j.consulta ?? {
        id: "",
        pregunta: texto.trim(),
        pregunta_norm: normalizarPregunta(texto),
        respuesta: j.respuesta,
        intereses: j.intereses,
        autor_id: yo,
        created_at: new Date().toISOString(),
      };
      if (c.id) setHistorial((h) => [c, ...h]);
      setActual(c);
      setRecienHecha(true);
      marcarUrl(c.id || null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCargando(false);
    }
  }

  async function borrar(c: Consulta) {
    if (!confirm(`¿Borrar del historial la pregunta «${c.pregunta}»?`)) return;
    const r = await borrarConsulta(c.id);
    if ("error" in r) return setError(r.error ?? "No se pudo borrar.");
    setHistorial((h) => h.filter((x) => x.id !== c.id));
    if (actual?.id === c.id) {
      setActual(null);
      marcarUrl(null);
    }
  }

  useEffect(() => {
    // Pregunta que llega desde el buscador de arriba (?q=…)
    if (inicial && !consultaInicial && yaPregunto.current !== inicial) {
      yaPregunto.current = inicial;
      setQ(inicial);
      void preguntar(inicial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inicial]);

  const t = sinAcentos(q.trim());
  const escribiendoOtra = !actual || normalizarPregunta(q) !== actual.pregunta_norm;
  const coincidencias = t.length >= 3 && escribiendoOtra ? intereses.filter((i) => sinAcentos(`${i.nombre} ${i.ref_inicial}`).includes(t)).slice(0, 8) : [];
  const yaHechas = !cargando && escribiendoOtra ? parecidas(q, historial) : [];

  const filtrado = useMemo(() => {
    const f = sinAcentos(filtro.trim());
    return historial.filter((c) => (!soloMias || c.autor_id === yo) && (!f || sinAcentos(`${c.pregunta} ${c.respuesta}`).includes(f)));
  }, [historial, filtro, soloMias, yo]);

  return (
    <div className="max-w-3xl space-y-4" ref={arriba}>
      <div>
        <h1 className="text-2xl font-bold">Preguntar al CRM</h1>
        <p className="text-ink-2 text-sm">
          Escribe una pregunta sobre cualquier interés, inversión aterrizada, gestión o total. La IA revisa todo el CRM para responder. Cada respuesta queda en el historial del equipo.
        </p>
      </div>
      <form
        className="card p-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void preguntar();
        }}
      >
        <input className="input text-[15px]" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="¿Qué ha pasado con…?" />
        <button className="btn btn-primary" disabled={cargando || !q.trim()}>{cargando ? "Buscando…" : "Preguntar"}</button>
      </form>

      {yaHechas.length > 0 && (
        <div className="card p-3">
          <div className="text-[12px] text-ink-3 mb-1">Ya se preguntó algo parecido (ábrelo sin volver a preguntar):</div>
          <ul className="space-y-1">
            {yaHechas.map((c) => (
              <li key={c.id}>
                <button className="text-accent hover:underline text-left text-[13.5px]" onClick={() => abrir(c)}>{c.pregunta}</button>
                <span className="text-[11.5px] text-ink-3"> · {fechaHora(c.created_at)}{quien(c.autor_id) ? ` · ${quien(c.autor_id)!.iniciales}` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {coincidencias.length > 0 && (
        <div className="card p-3">
          <div className="text-[12px] text-ink-3 mb-1">Ir directo a:</div>
          <ul className="flex flex-wrap gap-1.5">
            {coincidencias.map((i) => (
              <li key={i.id}>
                <Link href={`/intereses/${i.id}`} className="chip hover:underline !text-[12.5px]">{i.nombre}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {cargando && <div className="card p-4 text-ink-3 text-[13.5px]">Revisando el CRM… (unos 20 a 40 segundos)</div>}
      {error && <p className="text-bad text-[13px]">{error}</p>}

      {actual && (
        <div className="card p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="font-semibold text-[15px]">{actual.pregunta}</div>
            {!recienHecha && (
              <button className="btn btn-sm" onClick={() => void preguntar(actual.pregunta, true)} disabled={cargando}>
                Volver a preguntar con datos actuales
              </button>
            )}
          </div>
          <div className="text-[12px] text-ink-3">
            {recienHecha
              ? "Respuesta nueva · guardada en el historial"
              : `Respuesta guardada del ${fechaHora(actual.created_at)}${quien(actual.autor_id) ? ` · preguntó ${quien(actual.autor_id)!.nombre}` : ""}. El CRM pudo cambiar desde entonces.`}
          </div>
          <div className="text-[14px] leading-relaxed whitespace-pre-line">{actual.respuesta}</div>
          {actual.intereses.length > 0 && (
            <div className="border-t border-line pt-2">
              <div className="text-[12px] text-ink-3 mb-1">Intereses mencionados (etapa actual):</div>
              <ul className="flex flex-wrap gap-1.5">
                {actual.intereses.map((i) => {
                  const f = intereses.find((x) => x.id === i.id);
                  return (
                    <li key={i.id}>
                      <Link href={`/intereses/${i.id}`} className="chip hover:underline !text-[12.5px] gap-1.5">
                        {f?.nombre ?? i.nombre} {f && <EtapaChip etapa={f.etapa} />}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <p className="text-[11.5px] text-ink-3">Respuesta generada con IA a partir de los datos del CRM. Verifica los datos importantes en la ficha.</p>
        </div>
      )}

      {!actual && !cargando && historial.length === 0 && (
        <div className="text-[13px]">
          <div className="text-ink-3 mb-1">Ejemplos:</div>
          <ul className="space-y-1">
            {EJEMPLOS.map((e) => (
              <li key={e}>
                <button className="text-accent hover:underline text-left" onClick={() => { setQ(e); void preguntar(e); }}>{e}</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {historial.length > 0 && (
        <section className="space-y-2 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Historial <span className="text-ink-3 text-sm font-normal">({historial.length})</span></h2>
            <div className="flex items-center gap-3">
              <label className="text-[12.5px] text-ink-2 flex items-center gap-1.5">
                <input type="checkbox" checked={soloMias} onChange={(e) => setSoloMias(e.target.checked)} /> Solo mías
              </label>
              <input className="input !w-48 !py-1 text-[13px]" placeholder="Buscar en el historial…" value={filtro} onChange={(e) => { setFiltro(e.target.value); setMostrar(POR_PAGINA); }} />
            </div>
          </div>
          {filtrado.length === 0 ? (
            <p className="text-[13px] text-ink-3">Nada en el historial coincide.</p>
          ) : (
            <ul className="card divide-y divide-line">
              {filtrado.slice(0, mostrar).map((c) => {
                const autor = quien(c.autor_id);
                return (
                  <li key={c.id} className={`flex gap-2 p-3 ${actual?.id === c.id ? "bg-accent/5" : ""}`}>
                    <button className="text-left flex-1 min-w-0" onClick={() => abrir(c)}>
                      <div className="text-[13.5px] font-medium text-ink hover:underline">{c.pregunta}</div>
                      <div className="text-[12px] text-ink-3 truncate">{c.respuesta.replace(/\s+/g, " ").slice(0, 160)}</div>
                      <div className="text-[11.5px] text-ink-3 mt-0.5">{fechaHora(c.created_at)}{autor ? ` · ${autor.iniciales}` : ""}</div>
                    </button>
                    {(c.autor_id === yo || esAdmin) && (
                      <button className="text-ink-3 hover:text-bad text-[12px] self-start" onClick={() => void borrar(c)} aria-label="Borrar del historial" title="Borrar del historial">
                        Borrar
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {filtrado.length > mostrar && (
            <button className="btn btn-sm" onClick={() => setMostrar((m) => m + POR_PAGINA)}>Ver más</button>
          )}
        </section>
      )}
    </div>
  );
}
