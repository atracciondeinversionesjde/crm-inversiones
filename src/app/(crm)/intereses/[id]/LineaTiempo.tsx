"use client";
import clsx from "clsx";
import Link from "next/link";
import { useState, useTransition } from "react";
import { diaMX, fechaCorta, fechaHora, hoyISO, ORIGEN_NOMBRE } from "@/lib/formato";
import { CANAL_NOMBRE, DIRECCION_NOMBRE, HITO_NOMBRE, HITOS, TIPO_COMUNICACION, tipoComunicacion, type Hito, type Notice, type NoticeEdicion, type TipoComunicacion } from "@/lib/tipos";
import type { DocConUrl } from "./Documentos";
import { agregarNotice, desligarNotice, editarNotice, revertirEdicion } from "./acciones";

export type GestionBreve = { id: string; actor: string; fecha_envio: string | null; descripcion: string | null };

export function LineaTiempo({
  interestId,
  notices,
  anexos,
  ediciones,
  gestiones,
  resultados,
  puedeEditar,
}: {
  interestId: string;
  notices: Notice[];
  anexos: Record<string, DocConUrl[]>;
  ediciones: Record<string, NoticeEdicion[]>;
  gestiones: GestionBreve[];
  resultados: Record<string, string[]>; // notice → gestiones que lo originaron
  puedeEditar: boolean;
}) {
  const gestionPorId = new Map(gestiones.map((g) => [g.id, g]));
  const [abierto, setAbierto] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [errorEd, setErrorEd] = useState<string | null>(null);
  const [historial, setHistorial] = useState<string | null>(null);
  const [form, setForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, start] = useTransition();
  const [ocultos, setOcultos] = useState<Set<TipoComunicacion>>(new Set());
  const conteo = Object.fromEntries(TIPO_COMUNICACION.map((t) => [t.id, notices.filter((n) => tipoComunicacion(n) === t.id).length])) as Record<TipoComunicacion, number>;
  const alternar = (t: TipoComunicacion) =>
    setOcultos((s) => {
      const n = new Set(s);
      if (n.has(t)) n.delete(t);
      else n.add(t);
      return n;
    });

  const [orden, setOrden] = useState<"evento" | "registro">("evento");
  const visibles = notices
    .filter((n) => !ocultos.has(tipoComunicacion(n)))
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
        <div className="w-full flex flex-wrap gap-1.5 items-center" role="group" aria-label="Tipos de comunicación">
          <span className="text-[12px] text-ink-3 mr-0.5">Mostrar:</span>
          {TIPO_COMUNICACION.filter((t) => conteo[t.id] > 0).map((t) => (
            <label
              key={t.id}
              title={t.ayuda}
              className={clsx("chip cursor-pointer select-none !text-[12px]", !ocultos.has(t.id) ? "!bg-accent-soft !text-accent" : "line-through opacity-60")}
            >
              <input type="checkbox" className="sr-only" checked={!ocultos.has(t.id)} onChange={() => alternar(t.id)} />
              {!ocultos.has(t.id) ? "✓" : "○"} {t.nombre} ({conteo[t.id]})
            </label>
          ))}
          {ocultos.size > 0 && (
            <button className="text-[12px] text-accent hover:underline" onClick={() => setOcultos(new Set())}>Ver todos</button>
          )}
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
          <CamposNotice gestiones={gestiones} />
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
          const terc = n.direccion === "terceros";
          const origenes = (resultados[n.id] ?? []).map((id) => gestionPorId.get(id)).filter((g): g is GestionBreve => !!g);
          const desfase = n.fecha && n.origen !== "importacion" ? Math.round((Date.parse(diaMX(n.created_at)) - Date.parse(n.fecha)) / 86400000) : 0;
          const docsNotice = anexos[n.id] ?? [];
          const pdfNotice = docsNotice.find((d) => d.categoria === "notice");
          const enlace = pdfNotice?.url ?? n.drive_url;
          const archivos = docsNotice.filter((d) => d.categoria !== "notice");
          const largo = (n.resumen ?? "").length > 280;
          const eds = ediciones[n.id] ?? [];
          return (
            <li key={n.id} className="relative pl-6 pb-4">
              {k < visibles.length - 1 && <span className="absolute left-[7px] top-4 bottom-0 w-px bg-line" aria-hidden />}
              <span
                className={clsx(
                  "absolute left-0 top-1 w-[15px] h-[15px] rounded-full border-2",
                  n.hito ? "bg-good border-good" : sale ? "bg-accent border-accent" : terc ? "bg-surface border-ink-3 border-dashed" : "bg-surface border-info",
                )}
                aria-hidden
              />
              {editando === n.id ? (
                <form
                  className="grid sm:grid-cols-2 gap-2 p-3 rounded-lg border border-line bg-surface-2"
                  action={(fd) =>
                    start(async () => {
                      setErrorEd(null);
                      const r = await editarNotice(n.id, interestId, fd);
                      if (r?.error) setErrorEd(r.error);
                      else setEditando(null);
                    })
                  }
                >
                  <div className="sm:col-span-2 text-[13px] font-semibold">Editar {n.numero}</div>
                  <CamposNotice n={n} gestiones={gestiones} ligadas={resultados[n.id] ?? []} />
                  <div className="sm:col-span-2">
                    <label className="label">Motivo del cambio (opcional)</label>
                    <input name="motivo" className="input" placeholder="Corrige la fecha · Se agregó lo que dijo la empresa en la llamada…" />
                  </div>
                  <p className="sm:col-span-2 text-[12px] text-ink-3">El valor anterior de cada campo queda guardado en el historial de este registro.</p>
                  {errorEd && <p className="text-bad text-[13px] sm:col-span-2">{errorEd}</p>}
                  <div className="sm:col-span-2 flex gap-2">
                    <button className="btn btn-primary btn-sm" disabled={pendiente}>Guardar cambios</button>
                    <button type="button" className="btn btn-sm" onClick={() => setEditando(null)}>Cancelar</button>
                  </div>
                </form>
              ) : (
              <>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-bold">{n.numero}</span>
                <span className="text-[12px] text-ink-3" title="Fecha del notice o de la conversación">{fechaCorta(n.fecha)}</span>
                <span
                  className={clsx("chip", sale ? "!bg-accent-soft !text-accent" : terc ? "!bg-surface-2 !text-ink-2" : "!bg-info-soft !text-info")}
                  title={DIRECCION_NOMBRE[n.direccion]}
                >
                  {sale ? "↗ Enviado" : n.direccion === "interno" ? "Nota" : terc ? "⇄ Entre terceros" : "↘ Recibido"}
                </span>
                {n.canal !== "oficio" && <span className="chip">{CANAL_NOMBRE[n.canal]}</span>}
                {n.hito && <span className="chip !bg-good-soft !text-good font-semibold" title="Logro del acompañamiento">★ {HITO_NOMBRE[n.hito]}</span>}
                {n.direccion === "entrante" && n.sin_accion && (
                  <span className="chip !bg-good-soft !text-good" title="Solo informa: no requiere acción de la JDE">✓ Sin acción</span>
                )}
                <span className="text-[12px] text-ink-2">
                  {n.remitente ?? "?"} → {n.destinatarios ?? "?"}
                  {n.cc && <span className="text-ink-3"> · CC: {n.cc}</span>}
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
                {eds.length > 0 && (
                  <>
                    {" · "}
                    <button className="text-accent hover:underline" onClick={() => setHistorial(historial === n.id ? null : n.id)} title="Ver qué cambió, quién y cuándo">
                      Editado {eds.length === 1 ? "1 vez" : `${eds.length} veces`} (última: {fechaHora(eds[0].editado_at)}
                      {eds[0].team_members?.iniciales ? ` por ${eds[0].team_members.iniciales}` : ""})
                    </button>
                  </>
                )}
              </div>
              {origenes.length > 0 && (
                <div className="text-[12px] text-good mt-0.5">
                  Resultado de la gestión: {origenes.map((g) => `${g.actor} (${fechaCorta(g.fecha_envio)})`).join(" · ")}
                </div>
              )}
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
                    {pdfNotice?.copia ? "Abrir notice" : "Abrir notice (Drive)"}
                  </a>
                )}
                {archivos.map((f, k) => (
                  <a key={k} href={f.url ?? undefined} target="_blank" rel="noreferrer" className="chip !text-[11.5px] hover:underline" title={f.nombre}>
                    {f.tipo === "application/pdf" ? "📄" : f.tipo?.startsWith("image/") ? "🖼" : f.tipo === "message/rfc822" ? "✉" : "📎"} {f.nombre.length > 40 ? f.nombre.slice(0, 37) + "…" : f.nombre}
                  </a>
                ))}
                {n.refs?.length > 0 && <span className="text-ink-3">Ref.: {n.refs.join("; ")}</span>}
                {puedeEditar && (
                  <button
                    className="text-ink-3 hover:text-accent ml-auto"
                    onClick={() => {
                      setErrorEd(null);
                      setEditando(n.id);
                    }}
                  >
                    Editar
                  </button>
                )}
                {eds.length > 0 && (
                  <button className={clsx("text-ink-3 hover:text-accent", !puedeEditar && "ml-auto")} onClick={() => setHistorial(historial === n.id ? null : n.id)}>
                    {historial === n.id ? "Ocultar historial" : "Historial"}
                  </button>
                )}
                {puedeEditar && (
                  <button
                    className="text-ink-3 hover:text-bad"
                    onClick={() => confirm("¿Quitar este notice de este interés? (No se borra del registro general.)") && start(() => desligarNotice(n.id, interestId).then(() => {}))}
                  >
                    Desligar
                  </button>
                )}
              </div>
              </>
              )}
              {historial === n.id && eds.length > 0 && (
                <Historial
                  eds={eds}
                  puedeEditar={puedeEditar}
                  pendiente={pendiente}
                  revertir={(id) =>
                    confirm("¿Regresar los campos de esta edición a su valor anterior? Quedará registrado como una edición nueva.") &&
                    start(async () => {
                      const r = await revertirEdicion(id, interestId);
                      if (r?.error) alert(r.error);
                    })
                  }
                />
              )}
            </li>
          );
        })}
        {!visibles.length && <li className="text-ink-3">Sin comunicaciones registradas.</li>}
      </ol>
    </section>
  );
}


/** Campos de un notice; con `n` se llenan con sus valores actuales (para editar). */
function CamposNotice({ n, gestiones, ligadas = [] }: { n?: Notice; gestiones: GestionBreve[]; ligadas?: string[] }) {
  return (
    <>
      <div>
        <label className="label">Número o etiqueta</label>
        <input name="numero" className="input" placeholder="ECO/3100/2026 · Mensaje WA 28-11-2026" defaultValue={n?.numero} required />
      </div>
      <div>
        <label className="label">Fecha</label>
        <input name="fecha" type="date" className="input" defaultValue={n ? (n.fecha ?? "") : hoyISO()} />
      </div>
      <div>
        <label className="label">Canal</label>
        <select name="canal" className="select" defaultValue={n?.canal ?? "oficio"}>
          {Object.entries(CANAL_NOMBRE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Dirección</label>
        <select name="direccion" className="select" defaultValue={n?.direccion ?? "entrante"}>
          {Object.entries(DIRECCION_NOMBRE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Remitente</label>
        <input name="remitente" className="input" placeholder="Consulmex Mumbai · JDE" defaultValue={n?.remitente ?? ""} />
      </div>
      <div>
        <label className="label">Destinatarios</label>
        <input name="destinatarios" className="input" placeholder="JDE · DGCP, AMSDE" defaultValue={n?.destinatarios ?? ""} />
      </div>
      <div className="sm:col-span-2">
        <label className="label">En copia (CC)</label>
        <input name="cc" className="input" placeholder="Consulmex Brownsville, SSAN" defaultValue={n?.cc ?? ""} />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Asunto</label>
        <input name="asunto" className="input" defaultValue={n?.asunto ?? ""} />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Resumen / novedades</label>
        <textarea name="resumen" className="textarea" rows={n ? 5 : 3} defaultValue={n?.resumen ?? ""} />
      </div>
      <div>
        <label className="label">Referencias citadas (separadas por coma)</label>
        <input name="refs" className="input" placeholder="MBI00844, ECO/2970/2026" defaultValue={n?.refs?.join(", ") ?? ""} />
      </div>
      <div>
        <label className="label">Enlace (Drive u otro)</label>
        <input name="drive_url" className="input" placeholder="https://…" defaultValue={n?.drive_url ?? ""} />
      </div>
      <div>
        <label className="label">Logro (hito)</label>
        <select name="hito" className="select" defaultValue={n?.hito ?? ""}>
          <option value="">Sin logro</option>
          {HITOS.map((h) => <option key={h.id} value={h.id} title={h.ayuda}>★ {h.nombre}</option>)}
        </select>
      </div>
      <div className="flex items-end pb-2">
        <label className="inline-flex items-center gap-2 text-[13px]" title="Solo aplica a lo recibido por la JDE">
          <input type="checkbox" name="sin_accion" defaultChecked={!!n?.sin_accion} /> No requiere acción de la JDE (solo informa)
        </label>
      </div>
      {gestiones.length > 0 && (
        <fieldset className="sm:col-span-2">
          <legend className="label">¿Es resultado de alguna gestión de la JDE?</legend>
          <input type="hidden" name="gestiones_enviadas" value="1" />
          <div className="max-h-40 overflow-auto rounded border border-line bg-surface p-2 space-y-1">
            {gestiones.map((g) => (
              <label key={g.id} className="flex items-start gap-2 text-[12.5px]">
                <input type="checkbox" name="gestiones" value={g.id} defaultChecked={ligadas.includes(g.id)} className="mt-0.5" />
                <span>
                  <b>{g.actor}</b> <span className="text-ink-3">{fechaCorta(g.fecha_envio)}</span>
                  {g.descripcion && <span className="text-ink-2"> · {g.descripcion.length > 90 ? g.descripcion.slice(0, 87) + "…" : g.descripcion}</span>}
                </span>
              </label>
            ))}
          </div>
          <p className="text-[11.5px] text-ink-3 mt-1">Al ligarla, la gestión pasa a «Respondida».</p>
        </fieldset>
      )}
    </>
  );
}

const CAMPO_NOMBRE: Record<string, string> = {
  numero: "Número",
  fecha: "Fecha",
  canal: "Canal",
  direccion: "Dirección",
  remitente: "Remitente",
  destinatarios: "Destinatarios",
  cc: "En copia",
  asunto: "Asunto",
  resumen: "Resumen",
  refs: "Referencias",
  drive_url: "Enlace",
  sin_accion: "No requiere acción",
  hito: "Logro",
};

function valor(campo: string, v: unknown): string {
  if (v == null || v === "" || (Array.isArray(v) && !v.length)) return "(vacío)";
  if (typeof v === "boolean") return v ? "Sí" : "No";
  if (campo === "hito") return HITO_NOMBRE[v as Hito] ?? String(v);
  if (Array.isArray(v)) return v.join("; ");
  if (campo === "fecha") return fechaCorta(String(v));
  if (campo === "canal") return CANAL_NOMBRE[v as keyof typeof CANAL_NOMBRE] ?? String(v);
  if (campo === "direccion") return DIRECCION_NOMBRE[v as keyof typeof DIRECCION_NOMBRE] ?? String(v);
  return String(v);
}

function Historial({
  eds,
  puedeEditar,
  pendiente,
  revertir,
}: {
  eds: NoticeEdicion[];
  puedeEditar: boolean;
  pendiente: boolean;
  revertir: (id: string) => void;
}) {
  return (
    <div className="mt-2 rounded-lg border border-line bg-surface-2 p-3 text-[12.5px]">
      <div className="font-semibold mb-2">Historial de ediciones</div>
      <ol className="space-y-3">
        {eds.map((e) => (
          <li key={e.id} className="border-l-2 border-line pl-3">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-semibold">{fechaHora(e.editado_at)}</span>
              <span className="text-ink-2">{e.team_members ? `${e.team_members.nombre} (${e.team_members.iniciales})` : "Proceso automático"}</span>
              {puedeEditar && (
                <button className="text-[12px] text-ink-3 hover:text-accent ml-auto" disabled={pendiente} onClick={() => revertir(e.id)}>
                  Revertir esta edición
                </button>
              )}
            </div>
            {e.motivo && <div className="text-ink-2 italic">Motivo: {e.motivo}</div>}
            <ul className="mt-1 space-y-1">
              {Object.entries(e.cambios).map(([campo, c]) => {
                const antes = valor(campo, c.antes);
                const despues = valor(campo, c.despues);
                if (antes.length + despues.length < 160)
                  return (
                    <li key={campo}>
                      <span className="text-ink-3">{CAMPO_NOMBRE[campo] ?? campo}: </span>
                      <span className="line-through text-bad/80 break-words">{antes}</span>
                      <span className="text-ink-3"> → </span>
                      <span className="text-good break-words">{despues}</span>
                    </li>
                  );
                return (
                  <li key={campo}>
                    <div className="text-ink-3">{CAMPO_NOMBRE[campo] ?? campo}:</div>
                    <div className="grid sm:grid-cols-2 gap-2 mt-0.5">
                      <div className="rounded border border-line bg-surface p-2">
                        <div className="text-[11px] font-semibold text-bad mb-0.5">Antes</div>
                        <div className="whitespace-pre-line break-words text-ink-2">{antes}</div>
                      </div>
                      <div className="rounded border border-line bg-surface p-2">
                        <div className="text-[11px] font-semibold text-good mb-0.5">Después</div>
                        <div className="whitespace-pre-line break-words">{despues}</div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
      <p className="text-[11.5px] text-ink-3 mt-2">El historial no se puede modificar ni borrar.</p>
    </div>
  );
}
