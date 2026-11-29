"use client";
import { useEffect, useState, useTransition } from "react";
import { fechaCorta } from "@/lib/formato";
import { TIPOS_ECO, type InterestSummary } from "@/lib/tipos";
import { guardarBorrador } from "./acciones";

type Resultado = { tipo: string; para: string; cc: string; asunto: string; cuerpo: string; para_revisar: string[] };
type Guardado = { id: string; tipo: string; asunto: string | null; created_at: string; para: string | null; cc: string | null; cuerpo: string | null };

function descargarWord(r: Resultado) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(r.asunto)}</title>
<style>body{font-family:Arial,sans-serif;font-size:11pt;line-height:1.4} p{margin:0 0 10pt;text-align:justify} .meta{color:#555;font-size:9.5pt}</style></head><body>
<p class="meta"><b>Para:</b> ${esc(r.para)}<br><b>CC:</b> ${esc(r.cc)}<br><b>Asunto:</b> ${esc(r.asunto)}</p>
${r.cuerpo.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("\n")}
</body></html>`;
  const blob = new Blob(["﻿" + html], { type: "application/msword" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${r.asunto.replace(/[^\p{L}\p{N}]+/gu, "_").slice(0, 80)}.doc`;
  a.click();
}

export function Borrador({ interes, borradores, puedeEditar, tipoInicial }: { interes: InterestSummary; borradores: Guardado[]; puedeEditar: boolean; tipoInicial?: string | null }) {
  const [tipo, setTipo] = useState(tipoInicial && TIPOS_ECO.some((x) => x.id === tipoInicial) ? tipoInicial : "agradecimiento");
  const [destinatario, setDestinatario] = useState("");
  const [instrucciones, setInstrucciones] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [r, setR] = useState<Resultado | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [guardando, start] = useTransition();
  const [guardado, setGuardado] = useState(false);

  // Al llegar desde "Mi semana" o del análisis (?borrador=tipo), llevar la vista al panel
  useEffect(() => {
    if (tipoInicial) document.getElementById("panel-borrador")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [tipoInicial]);

  const def = TIPOS_ECO.find((t) => t.id === tipo)!;

  async function generar() {
    setCargando(true);
    setError(null);
    setGuardado(false);
    try {
      const res = await fetch("/api/ia/borrador", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interestId: interes.id, tipo, destinatario, instrucciones }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "No se pudo generar el borrador");
      setR(j);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCargando(false);
    }
  }

  const copiar = async () => {
    if (!r) return;
    await navigator.clipboard.writeText(`${r.asunto}\n\n${r.cuerpo}`);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  if (!puedeEditar) return null;
  return (
    <section className="card p-4" id="panel-borrador">
      <h2 className="font-bold">Redactar notice de seguimiento</h2>
      <p className="text-[12px] text-ink-3 mb-3">Claude redacta el primer borrador con el estilo de los ECO del equipo, usando todo el historial de este interés.</p>
      <div className="grid gap-2">
        <div>
          <label className="label">Tipo de notice</label>
          <select className="select" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            {TIPOS_ECO.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
          </select>
          <p className="text-[12px] text-ink-3 mt-1">{def.descripcion}</p>
        </div>
        {def.destino !== "rme" && (
          <div>
            <label className="label">Destinatario</label>
            <input className="input" list="lista-actores-global" value={destinatario} onChange={(e) => setDestinatario(e.target.value)} placeholder="AMSDE, DGCP, SE, SENER, CANIETI…" />
          </div>
        )}
        <div>
          <label className="label">Instrucciones adicionales (opcional)</label>
          <textarea className="textarea" rows={2} value={instrucciones} onChange={(e) => setInstrucciones(e.target.value)} placeholder="Ej.: pedir que confirme fechas de la visita; mencionar que se compartirá el formulario de AMPIP" />
        </div>
        <button className="btn btn-primary justify-center" onClick={generar} disabled={cargando || (def.destino === "actor" && !destinatario.trim())}>
          {cargando ? "Redactando… (puede tardar un minuto)" : r ? "Generar otra versión" : "Generar borrador"}
        </button>
        {error && <p className="text-bad text-[13px]">{error}</p>}
      </div>

      {r && (
        <div className="mt-4 space-y-2">
          <div className="grid gap-1 text-[12.5px]">
            <label className="label !mb-0">Para</label>
            <input className="input" value={r.para} onChange={(e) => setR({ ...r, para: e.target.value })} />
            <label className="label !mb-0 mt-1">CC</label>
            <input className="input" value={r.cc} onChange={(e) => setR({ ...r, cc: e.target.value })} />
            <label className="label !mb-0 mt-1">Asunto</label>
            <input className="input font-semibold" value={r.asunto} onChange={(e) => setR({ ...r, asunto: e.target.value })} />
          </div>
          <textarea className="textarea font-[Arial] text-[13px] leading-relaxed" rows={18} value={r.cuerpo} onChange={(e) => setR({ ...r, cuerpo: e.target.value })} />
          {r.para_revisar.length > 0 && (
            <div className="rounded-lg bg-warn-soft text-warn p-3 text-[12.5px]">
              <b>Antes de enviar, revisa:</b>
              <ul className="list-disc ml-5 mt-1">{r.para_revisar.map((x, k) => <li key={k}>{x}</li>)}</ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-sm" onClick={copiar}>{copiado ? "✓ Copiado" : "Copiar texto"}</button>
            <button className="btn btn-sm" onClick={() => descargarWord(r)}>Descargar Word</button>
            <a
              className="btn btn-sm"
              href={`mailto:${encodeURIComponent(r.para.replace(/.*<(.+)>.*/, "$1"))}?cc=${encodeURIComponent(r.cc.match(/[\w.+-]+@[\w.-]+/g)?.join(",") ?? "")}&subject=${encodeURIComponent(r.asunto)}&body=${encodeURIComponent(r.cuerpo.slice(0, 1800))}`}
            >
              Abrir en el correo
            </a>
            <button
              className="btn btn-sm"
              disabled={guardando || guardado}
              onClick={() =>
                start(async () => {
                  await guardarBorrador(interes.id, { tipo: r.tipo, para: r.para, cc: r.cc, asunto: r.asunto, cuerpo: r.cuerpo, instrucciones });
                  setGuardado(true);
                })
              }
            >
              {guardado ? "✓ Guardado" : "Guardar borrador"}
            </button>
          </div>
          <p className="text-[11.5px] text-ink-3">
            Cuando lo envíes desde Outlook, reenvía el correo al CRM o captúralo para que quede en la línea de tiempo con su número ECO.
          </p>
        </div>
      )}

      {borradores.length > 0 && (
        <details className="mt-4">
          <summary className="text-[12.5px] text-accent cursor-pointer">Borradores guardados ({borradores.length})</summary>
          <ul className="mt-2 divide-y divide-line text-[12.5px]">
            {borradores.map((b) => (
              <li key={b.id} className="py-1.5 flex gap-2">
                <span className="text-ink-3 w-20 shrink-0">{fechaCorta(b.created_at)}</span>
                <button
                  className="text-left hover:underline flex-1"
                  onClick={() => setR({ tipo: b.tipo, para: b.para ?? "", cc: b.cc ?? "", asunto: b.asunto ?? "", cuerpo: b.cuerpo ?? "", para_revisar: [] })}
                >
                  {b.asunto}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
