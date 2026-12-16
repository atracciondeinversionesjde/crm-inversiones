"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { fechaCorta } from "@/lib/formato";
import { CATEGORIA_DOC, type Documento } from "@/lib/tipos";
import { borrarDocumento, registrarDocumento } from "./acciones";

export type DocConUrl = Documento & { url: string | null; copia: boolean };

const ORDEN: Documento["categoria"][] = ["ficha", "carta", "anexo", "notice", "correo", "otro"];
const ICONO: Record<Documento["categoria"], string> = { ficha: "📄", carta: "🏅", anexo: "📎", notice: "✉", correo: "📨", otro: "📁" };

export function Documentos({ interestId, docs, puedeEditar }: { interestId: string; docs: DocConUrl[]; puedeEditar: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [categoria, setCategoria] = useState<Documento["categoria"]>("anexo");
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verNotices, setVerNotices] = useState(false);

  async function subir(files: FileList | null) {
    if (!files?.length) return;
    setSubiendo(true);
    setError(null);
    try {
      const sb = supabaseBrowser();
      for (const f of Array.from(files)) {
        const limpio = f.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\-]+/g, "_");
        const path = `documentos/${interestId}/${Date.now()}_${limpio}`;
        const { error: e } = await sb.storage.from("adjuntos").upload(path, f, { contentType: f.type || "application/octet-stream" });
        if (e) throw new Error(`No se pudo subir ${f.name}: ${e.message}`);
        const r = await registrarDocumento(interestId, { path, nombre: f.name, tipo: f.type || "application/octet-stream", tamano: f.size, categoria });
        if (r?.error) throw new Error(r.error);
      }
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSubiendo(false);
      if (input.current) input.current.value = "";
    }
  }

  const grupos = ORDEN.map((c) => ({ c, xs: docs.filter((d) => d.categoria === c) })).filter((g) => g.xs.length);
  const sinCopia = docs.filter((d) => !d.copia).length;

  return (
    <section className="card p-4">
      <div className="flex items-center gap-2">
        <div>
          <h2 className="font-bold">Documentos ({docs.length})</h2>
          <p className="text-[12px] text-ink-3">Ficha, cartas, anexos de correos y los notices completos</p>
        </div>
      </div>
      {sinCopia > 0 && (
        <p className="text-[11.5px] text-ink-3 mt-1">
          {sinCopia} se abren desde Google Drive (todavía no tienen copia en el CRM).
        </p>
      )}
      <div className="mt-2 space-y-3">
        {grupos.map(({ c, xs }) => {
          const plegado = c === "notice" && !verNotices && xs.length > 3;
          return (
            <div key={c}>
              <div className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-3 mb-1">
                {CATEGORIA_DOC[c]} ({xs.length})
                {c === "notice" && xs.length > 3 && (
                  <button className="ml-2 normal-case font-normal text-accent hover:underline" onClick={() => setVerNotices((v) => !v)}>
                    {verNotices ? "ocultar" : "ver todos"}
                  </button>
                )}
              </div>
              <ul className="space-y-0.5">
                {(plegado ? xs.slice(0, 3) : xs).map((d) => (
                  <li key={d.id} className="flex items-center gap-2 text-[13px] group">
                    <span aria-hidden>{ICONO[d.categoria]}</span>
                    <a href={d.url!} target="_blank" rel="noreferrer" className="hover:underline truncate flex-1" title={d.nombre}>
                      {d.nombre}
                    </a>
                    {!d.copia && <span className="text-[11px] text-ink-3" title="Se abre en Google Drive">Drive</span>}
                    <span className="text-[11px] text-ink-3">{fechaCorta(d.created_at)}</span>
                    {puedeEditar && !d.drive_id && (
                      <button
                        className="text-[11px] text-ink-3 hover:text-bad opacity-0 group-hover:opacity-100"
                        onClick={() => confirm(`¿Quitar «${d.nombre}»?`) && borrarDocumento(d.id, interestId).then(() => router.refresh())}
                      >
                        Quitar
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {!docs.length && <p className="text-[13px] text-ink-3">Sin documentos todavía.</p>}
      </div>
      {puedeEditar && (
        <div className="mt-3 flex flex-wrap gap-2 items-center">
          <select className="select !w-auto !py-1 !text-[12.5px]" value={categoria} onChange={(e) => setCategoria(e.target.value as Documento["categoria"])} aria-label="Tipo de documento">
            {(["ficha", "anexo", "carta", "otro"] as const).map((c) => <option key={c} value={c}>{CATEGORIA_DOC[c]}</option>)}
          </select>
          <button className="btn btn-sm" disabled={subiendo} onClick={() => input.current?.click()}>
            {subiendo ? "Subiendo…" : "+ Subir documento"}
          </button>
          <input ref={input} type="file" multiple className="hidden" onChange={(e) => subir(e.target.files)} />
          {error && <span className="text-bad text-[12px] w-full">{error}</span>}
        </div>
      )}
    </section>
  );
}
