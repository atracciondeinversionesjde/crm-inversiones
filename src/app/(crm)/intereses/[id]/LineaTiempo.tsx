"use client";
import clsx from "clsx";
import Link from "next/link";
import { useState, useTransition } from "react";
import { diaMX, fechaCorta, fechaHora, hoyISO, ORIGEN_NOMBRE } from "@/lib/formato";
import { CANAL_NOMBRE, type Notice } from "@/lib/tipos";
import { agregarNotice, desligarNotice } from "./acciones";

export function LineaTiempo({
  interestId,
  notices,
  anexos,
  puedeEditar,
}: {
  interestId: string;
  notices: Notice[];
  anexos: Record<string, { nombre: string; url: string; tipo: string | null }[]>;
  puedeEditar: boolean;
}) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const [form, setForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, start] = useTransition();
  const [filtro, setFiltro] = useState<"todos" | "entrante" | "saliente">("todos");

  const [orden, setOrden] = useState<"evento" | "registro">("evento");
  const visibles = notices
    .filter((n) => filtro === "todos" || n.direccion === filtro)
    .sort((a, b) =>
      orden === "registro"
        ? b.created_at.localeCompare(a.created_at)
        : (b.fecha ?? "").localeCompare(a.fecha ?? "") || b.created_at.localeCompare(a.created_at),
    );

  return (
    <section className="card">
      <div className="p-4 border-b border-line flex flex-wrap items-center gap-2">
        <div>
          <h2 className="font-bold">Línea de tiempo</h2>
          <p className="text-[12px] text-ink-3">
            {notices.length} comunicaciones ·{" "}
            <select className="bg-transparent underline cursor-pointer" value={orden} onChange={(e) => setOrden(e.target.value as "evento" | "registro")} aria-label="Ordenar">
              <option value="evento">por fecha del notice</option>
              <option value="registro">por fecha de registro en el CRM</option>
            </select>
          </p>
        </div>
        <div className="ml-auto flex gap-1">
          {(["todos", "entrante", "saliente"] as const).map((f) => (
            <button key={f} className={clsx("btn btn-sm", filtro === f && "!bg-surface-2 !border-ink-3")} onClick={() => setFiltro(f)}>
              {f === "todos" ? "Todos" : f === "entrante" ? "Recibidos" : "Enviados (ECO)"}
            </button>
          ))}
        </div>
        {puedeEditar && (
          <div className="flex gap-1 w-full sm:w-auto">
            <Link href={`/captura?interes=${interestId}`} className="btn btn-sm btn-primary">+ Capturar con IA</Link>
            <button className="btn btn-sm" onClick={() => setForm((v) => !v)}>+ Registro manual</button>
          </div>
        )}
      </div>

      {form && (
        <form
          className="p-4 border-b border-line grid sm:grid-cols-2 gap-2 bg-surface-2"
          action={(fd) =>
            start(async () => {
              setError(null);
              const r = await agregarNotice(interestId, fd);
              if (r?.error) setError(r.error);
              else setForm(false);
            })
          }
        >
          <div>
            <label className="label">Número o etiqueta</label>
            <input name="numero" className="input" placeholder="ECO/3100/2026 · Mensaje WA 28-11-2026" required />
          </div>
          <div>
            <label className="label">Fecha</label>
            <input name="fecha" type="date" className="input" defaultValue={hoyISO()} />
          </div>
          <div>
            <label className="label">Canal</label>
            <select name="canal" className="select" defaultValue="oficio">
              {Object.entries(CANAL_NOMBRE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Dirección</label>
            <select name="direccion" className="select" defaultValue="entrante">
              <option value="entrante">Recibido por la JDE</option>
              <option value="saliente">Enviado por la JDE</option>
              <option value="interno">Nota interna</option>
            </select>
          </div>
          <div>
            <label className="label">Remitente</label>
            <input name="remitente" className="input" placeholder="Consulmex Mumbai · JDE" />
          </div>
          <div>
            <label className="label">Destinatarios</label>
            <input name="destinatarios" className="input" placeholder="JDE · DGCP, AMSDE" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Resumen / novedades</label>
            <textarea name="resumen" className="textarea" rows={3} />
          </div>
          <div>
            <label className="label">Referencias citadas (separadas por coma)</label>
            <input name="refs" className="input" placeholder="MBI00844, ECO/2970/2026" />
          </div>
          <div>
            <label className="label">Enlace (Drive u otro)</label>
            <input name="drive_url" className="input" placeholder="https://…" />
          </div>
          {error && <p className="text-bad text-[13px] sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2 flex gap-2">
            <button className="btn btn-primary btn-sm" disabled={pendiente}>Guardar</button>
            <button type="button" className="btn btn-sm" onClick={() => setForm(false)}>Cancelar</button>
          </div>
        </form>
      )}

      <ol className="p-4 space-y-0">
        {visibles.map((n, k) => {
          const sale = n.direccion === "saliente";
          const desfase = n.fecha && n.origen !== "importacion" ? Math.round((Date.parse(diaMX(n.created_at)) - Date.parse(n.fecha)) / 86400000) : 0;
          const enlace = n.drive_url;
          const archivos = anexos[n.id] ?? [];
          const largo = (n.resumen ?? "").length > 280;
          return (
            <li key={n.id} className="relative pl-6 pb-4">
              {k < visibles.length - 1 && <span className="absolute left-[7px] top-4 bottom-0 w-px bg-line" aria-hidden />}
              <span
                className={clsx("absolute left-0 top-1 w-[15px] h-[15px] rounded-full border-2", sale ? "bg-accent border-accent" : "bg-surface border-info")}
                aria-hidden
              />
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-bold">{n.numero}</span>
                <span className="text-[12px] text-ink-3" title="Fecha del notice o de la conversación">{fechaCorta(n.fecha)}</span>
                <span className={clsx("chip", sale ? "!bg-accent-soft !text-accent" : "!bg-info-soft !text-info")}>
                  {sale ? "↗ Enviado" : n.direccion === "interno" ? "Nota" : "↘ Recibido"}
                </span>
                {n.canal !== "oficio" && <span className="chip">{CANAL_NOMBRE[n.canal]}</span>}
                <span className="text-[12px] text-ink-2">
                  {n.remitente ?? "?"} → {n.destinatarios ?? "?"}
                </span>
              </div>
              <div className="text-[11.5px] text-ink-3" title={`Registrado en el CRM el ${fechaHora(n.created_at)}`}>
                {n.origen === "importacion" ? (
                  <>Importado de la hoja original</>
                ) : (
                  <>
                    Registrado el {fechaHora(n.created_at)}
                    {n.team_members?.iniciales && <> por {n.team_members.iniciales}</>} · {ORIGEN_NOMBRE[n.origen] ?? n.origen}
                    {desfase > 0 && <span className="text-warn"> · capturado {desfase === 1 ? "1 día" : `${desfase} días`} después</span>}
                  </>
                )}
              </div>
              {n.asunto && <div className="text-[13px] font-semibold mt-0.5">{n.asunto}</div>}
              <p className={clsx("text-[13px] text-ink-2 mt-1 whitespace-pre-line", !abierto && largo && "line-clamp-4", abierto !== n.id && largo && "line-clamp-4")}>
                {n.resumen}
              </p>
              <div className="flex flex-wrap gap-3 mt-1 text-[12px]">
                {largo && (
                  <button className="text-accent hover:underline" onClick={() => setAbierto(abierto === n.id ? null : n.id)}>
                    {abierto === n.id ? "Ver menos" : "Ver completo"}
                  </button>
                )}
                {enlace && (
                  <a href={enlace} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                    Abrir documento
                  </a>
                )}
                {archivos.map((f, k) => (
                  <a key={k} href={f.url} target="_blank" rel="noreferrer" className="chip !text-[11.5px] hover:underline" title={f.nombre}>
                    {f.tipo === "application/pdf" ? "📄" : f.tipo?.startsWith("image/") ? "🖼" : f.tipo === "message/rfc822" ? "✉" : "📎"} {f.nombre.length > 40 ? f.nombre.slice(0, 37) + "…" : f.nombre}
                  </a>
                ))}
                {n.refs?.length > 0 && <span className="text-ink-3">Ref.: {n.refs.join("; ")}</span>}
                {puedeEditar && (
                  <button
                    className="text-ink-3 hover:text-bad ml-auto"
                    onClick={() => confirm("¿Quitar este notice de este interés? (No se borra del registro general.)") && start(() => desligarNotice(n.id, interestId).then(() => {}))}
                  >
                    Desligar
                  </button>
                )}
              </div>
            </li>
          );
        })}
        {!visibles.length && <li className="text-ink-3">Sin comunicaciones registradas.</li>}
      </ol>
    </section>
  );
}
