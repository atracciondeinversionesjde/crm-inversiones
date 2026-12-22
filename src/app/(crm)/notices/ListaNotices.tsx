"use client";
import clsx from "clsx";
import Link from "next/link";
import { useMemo, useState } from "react";
import { fechaCorta, fechaHora, ORIGEN_NOMBRE } from "@/lib/formato";
import { CANAL_NOMBRE, type Canal, type Direccion } from "@/lib/tipos";

export type FilaNotice = {
  id: string; numero: string; fecha: string | null; canal: Canal; direccion: Direccion; remitente: string | null; destinatarios: string | null;
  asunto: string | null; resumen: string | null; drive_url: string | null;
  created_at: string; origen: string; team_members: { iniciales: string } | null;
  notice_interests: { interests: { id: string; nombre: string; ref_inicial: string } | null }[];
};

export function ListaNotices({ notices }: { notices: FilaNotice[] }) {
  const [q, setQ] = useState("");
  const [dir, setDir] = useState("");
  const [canal, setCanal] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [n, setN] = useState(100);
  const [orden, setOrden] = useState<"evento" | "registro">("evento");

  const filas = useMemo(() => {
    const t = q.trim().toLowerCase();
    return notices.filter((x) => {
      if (dir && x.direccion !== dir) return false;
      if (canal && x.canal !== canal) return false;
      if (desde && (x.fecha ?? "") < desde) return false;
      if (hasta && (x.fecha ?? "9999") > hasta) return false;
      if (t) {
        const s = [x.numero, x.remitente, x.destinatarios, x.asunto, x.resumen, ...x.notice_interests.map((r) => r.interests?.nombre)].join(" ").toLowerCase();
        if (!s.includes(t)) return false;
      }
      return true;
    }).sort((a, b) => (orden === "registro" ? b.created_at.localeCompare(a.created_at) : (b.fecha ?? "").localeCompare(a.fecha ?? "")));
  }, [notices, q, dir, canal, desde, hasta, orden]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Notices</h1>
        <p className="text-ink-2 text-sm">Bitácora completa de comunicaciones de ida y vuelta · {filas.length} de {notices.length}</p>
      </div>
      <div className="card p-3 flex flex-wrap gap-2 items-center">
        <input className="input !w-72" placeholder="Buscar número, empresa, actor o texto…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select !w-auto" value={dir} onChange={(e) => setDir(e.target.value)} aria-label="Dirección">
          <option value="">Enviados y recibidos</option>
          <option value="entrante">Recibidos</option>
          <option value="saliente">Enviados por la JDE</option>
          <option value="terceros">Entre terceros</option>
          <option value="interno">Notas internas</option>
        </select>
        <select className="select !w-auto" value={canal} onChange={(e) => setCanal(e.target.value)} aria-label="Canal">
          <option value="">Todos los canales</option>
          {Object.entries(CANAL_NOMBRE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="select !w-auto" value={orden} onChange={(e) => setOrden(e.target.value as "evento" | "registro")} aria-label="Ordenar">
          <option value="evento">Ordenar por fecha del notice</option>
          <option value="registro">Ordenar por fecha de registro</option>
        </select>
        <label className="text-[12.5px] text-ink-2 inline-flex items-center gap-1">Desde <input type="date" className="input !w-auto" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
        <label className="text-[12.5px] text-ink-2 inline-flex items-center gap-1">Hasta <input type="date" className="input !w-auto" value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
      </div>
      <div className="card overflow-x-auto">
        <table className="tabla min-w-[900px]">
          <thead>
            <tr><th>Número</th><th>Fecha</th><th>Registrado</th><th>De → Para</th><th>Interés</th><th>Resumen</th></tr>
          </thead>
          <tbody>
            {filas.slice(0, n).map((x) => (
              <tr key={x.id}>
                <td className="whitespace-nowrap">
                  <span className={clsx("inline-block w-2 h-2 rounded-full mr-1.5", x.direccion === "saliente" ? "bg-accent" : x.direccion === "terceros" ? "bg-ink-3" : "bg-info")} aria-hidden />
                  {x.drive_url ? <a className="font-semibold hover:underline" href={x.drive_url} target="_blank" rel="noreferrer">{x.numero}</a> : <b>{x.numero}</b>}
                  {x.canal !== "oficio" && <div className="text-[11.5px] text-ink-3">{CANAL_NOMBRE[x.canal]}</div>}
                </td>
                <td className="whitespace-nowrap text-[12.5px]">{fechaCorta(x.fecha)}</td>
                <td className="whitespace-nowrap text-[12px] text-ink-3">
                  {x.origen === "importacion" ? "Hoja original" : (
                    <>
                      {fechaHora(x.created_at)}
                      <div>{x.team_members?.iniciales ? `${x.team_members.iniciales} · ` : ""}{ORIGEN_NOMBRE[x.origen] ?? x.origen}</div>
                    </>
                  )}
                </td>
                <td className="text-[12.5px] max-w-[200px]">{x.remitente} → {x.destinatarios}</td>
                <td className="text-[12.5px] max-w-[220px]">
                  {x.notice_interests.map((r) => r.interests && (
                    <div key={r.interests.id}><Link className="hover:underline text-accent" href={`/intereses/${r.interests.id}`}>{r.interests.nombre}</Link></div>
                  ))}
                </td>
                <td className="text-[12.5px] text-ink-2 max-w-[520px]"><div className="line-clamp-3">{x.resumen}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
        {filas.length > n && (
          <div className="p-3 text-center"><button className="btn btn-sm" onClick={() => setN((v) => v + 200)}>Mostrar más ({filas.length - n} restantes)</button></div>
        )}
      </div>
    </div>
  );
}
