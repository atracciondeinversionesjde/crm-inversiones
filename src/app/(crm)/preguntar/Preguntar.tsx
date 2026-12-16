"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { EtapaChip } from "@/components/Chips";
import type { Etapa, Estatus } from "@/lib/tipos";

type Fila = { id: string; nombre: string; ref_inicial: string; etapa: Etapa; estatus: Estatus; origen_registro: string };
type Respuesta = { respuesta: string; intereses: { id: string; nombre: string; ref: string }[] };

const EJEMPLOS = [
  "¿Qué ha pasado con VinFast?",
  "¿Cuánto monto traemos en intereses de inversión en seguimiento?",
  "¿Cuánta inversión hemos aterrizado y cuánto vino de intereses reportados?",
  "¿Qué intereses tienen gestiones con la SENER sin respuesta?",
  "¿Qué intereses hay en Tamaulipas y en qué etapa van?",
];

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function Preguntar({ intereses, inicial }: { intereses: Fila[]; inicial: string }) {
  const [q, setQ] = useState(inicial);
  const [r, setR] = useState<Respuesta | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const yaPregunto = useRef(false);

  async function preguntar(texto = q) {
    if (!texto.trim()) return;
    setCargando(true);
    setError(null);
    setR(null);
    try {
      const res = await fetch("/api/ia/preguntar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pregunta: texto }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setR(j);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    if (inicial && !yaPregunto.current) {
      yaPregunto.current = true;
      void preguntar(inicial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inicial]);

  const t = sinAcentos(q.trim());
  const coincidencias = t.length >= 3 ? intereses.filter((i) => sinAcentos(`${i.nombre} ${i.ref_inicial}`).includes(t)).slice(0, 8) : [];

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Preguntar al CRM</h1>
        <p className="text-ink-2 text-sm">Escribe una pregunta sobre cualquier interés, inversión aterrizada, gestión o total. La IA revisa todo el CRM para responder.</p>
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

      {coincidencias.length > 0 && !r && (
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

      {r && (
        <div className="card p-4 space-y-3">
          <div className="text-[14px] leading-relaxed whitespace-pre-line">{r.respuesta}</div>
          {r.intereses.length > 0 && (
            <div className="border-t border-line pt-2">
              <div className="text-[12px] text-ink-3 mb-1">Intereses mencionados:</div>
              <ul className="flex flex-wrap gap-1.5">
                {r.intereses.map((i) => {
                  const f = intereses.find((x) => x.id === i.id);
                  return (
                    <li key={i.id}>
                      <Link href={`/intereses/${i.id}`} className="chip hover:underline !text-[12.5px] gap-1.5">
                        {i.nombre} {f && <EtapaChip etapa={f.etapa} />}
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

      {!r && !cargando && (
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
    </div>
  );
}
