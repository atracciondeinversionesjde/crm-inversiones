import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EtapaChip, OrigenChip, SaludChip, TurnoChip } from "@/components/Chips";
import { cargarPesos } from "@/lib/datos";
import { fechaCorta, mdd } from "@/lib/formato";
import { puntaje, sugerenciaEtapa, TURNO_NOMBRE, turno } from "@/lib/reglas";
import { sesion } from "@/lib/sesion";
import { PIPE_NOMBRE, type Documento, type Gestion, type InterestSummary, type Miembro, type Consolidacion, type Notice, type NoticeEdicion, type Persona, type Tarea, RECONOCIMIENTO_NOMBRE } from "@/lib/tipos";
import { Analisis } from "./Analisis";
import { Borrador } from "./Borrador";
import { Consolidar, type InteresBreve } from "./Consolidar";
import { Datos } from "./Datos";
import { Documentos, type DocConUrl } from "./Documentos";
import { Etapas } from "./Etapas";
import { Gestiones, type ResultadoGestion } from "./Gestiones";
import { LineaTiempo } from "./LineaTiempo";
import { Logros } from "./Logros";
import { Revisiones } from "@/components/Revisiones";
import { detectarRevisiones } from "@/lib/revision";
import { Personas } from "./Personas";
import { Resumen } from "./Resumen";
import { Tareas } from "./Tareas";

export default async function Ficha({ params, searchParams }: PageProps<"/intereses/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const tipoBorrador = typeof sp.borrador === "string" ? sp.borrador : null;
  const { supabase, puedeEditar } = await sesion();

  const { data: i } = await supabase.from("interest_summary").select("*").eq("id", id).maybeSingle<InterestSummary>();
  if (!i) {
    // Si este interés se consolidó en otro, lleva al que se conservó
    const { data: c } = await supabase.from("consolidaciones").select("destino_id").eq("origen_id", id).order("hecho_at", { ascending: false }).limit(1).maybeSingle();
    if (c) redirect(`/intereses/${c.destino_id}`);
    notFound();
  }
  i.monto_usd = i.monto_usd == null ? null : Number(i.monto_usd);
  i.monto_aterrizado_usd = i.monto_aterrizado_usd == null ? null : Number(i.monto_aterrizado_usd);

  const [{ data: rel }, { data: gestiones }, { data: tareas }, { data: historial }, { data: equipo }, { data: actores }, { data: borradores }, { data: personas }, pesos] =
    await Promise.all([
      supabase.from("notice_interests").select("notices(*, team_members(iniciales))").eq("interest_id", id),
      supabase.from("gestiones").select("*").eq("interest_id", id).order("fecha_envio", { ascending: false }),
      supabase.from("tasks").select("*").eq("interest_id", id).order("created_at", { ascending: false }),
      supabase.from("stage_history").select("*, team_members(iniciales)").eq("interest_id", id).order("changed_at", { ascending: false }),
      supabase.from("team_members").select("*").eq("activo", true).order("nombre"),
      supabase.from("actors").select("id, nombre, tipo").order("nombre"),
      supabase.from("drafts").select("*").eq("interest_id", id).order("created_at", { ascending: false }).limit(10),
      supabase.from("personas").select("*").eq("interest_id", id).order("created_at"),
      cargarPesos(supabase),
    ]);
  const [{ data: otrosIntereses }, { data: consolidaciones }, revisiones] = await Promise.all([
    supabase.from("interest_summary").select("id, ref_inicial, nombre, rme_nombre, pais, etapa, estatus, total_notices, fecha_inicio").neq("id", id).order("nombre"),
    supabase.from("consolidaciones").select("*, team_members(iniciales, nombre)").eq("destino_id", id).order("hecho_at", { ascending: false }),
    detectarRevisiones(supabase, { interestId: id }),
  ]);

  const notices = ((rel ?? []) as unknown as { notices: Notice }[])
    .map((r) => r.notices)
    .filter(Boolean)
    .sort((a, b) => (b.fecha ?? "").localeCompare(a.fecha ?? "") || b.created_at.localeCompare(a.created_at));

  // Otros intereses que comparten notices (p. ej. un notice de la Embajada con varias empresas)
  const ids = notices.map((n) => n.id);
  const { data: hermanos } = ids.length
    ? await supabase.from("notice_interests").select("notice_id, interests(id, nombre)").in("notice_id", ids).neq("interest_id", id)
    : { data: [] };
  const { data: ediciones } = ids.length
    ? await supabase.from("notice_ediciones").select("*, team_members(iniciales, nombre)").in("notice_id", ids).order("editado_at", { ascending: false })
    : { data: [] };
  const idsGestiones = (gestiones ?? []).map((g) => g.id as string);
  const { data: ligas } = idsGestiones.length
    ? await supabase.from("gestion_resultados").select("gestion_id, notice_id").in("gestion_id", idsGestiones)
    : { data: [] };
  const noticePorId = new Map(notices.map((n) => [n.id, n]));
  const resultadosPorNotice: Record<string, string[]> = {};
  const resultadosPorGestion: Record<string, ResultadoGestion[]> = {};
  for (const l of ligas ?? []) {
    (resultadosPorNotice[l.notice_id] ??= []).push(l.gestion_id);
    const n = noticePorId.get(l.notice_id);
    if (n) (resultadosPorGestion[l.gestion_id] ??= []).push({ id: n.id, numero: n.numero, fecha: n.fecha, remitente: n.remitente, resumen: n.resumen, hito: n.hito });
  }
  for (const k in resultadosPorGestion) resultadosPorGestion[k].sort((a, b) => (a.fecha ?? "").localeCompare(b.fecha ?? ""));
  const edicionesPor: Record<string, NoticeEdicion[]> = {};
  for (const e of (ediciones ?? []) as NoticeEdicion[]) (edicionesPor[e.notice_id] ??= []).push(e);
  const relacionados = new Map<string, string>();
  for (const h of (hermanos ?? []) as unknown as { interests: { id: string; nombre: string } }[]) if (h.interests) relacionados.set(h.interests.id, h.interests.nombre);

  // Documentos del interés y de sus notices. Si ya hay copia en el CRM se usa; si no, el enlace de Drive.
  const { data: docsInteres } = await supabase.from("documentos").select("*").eq("interest_id", id);
  const { data: docsNotices } = ids.length ? await supabase.from("documentos").select("*").in("notice_id", ids) : { data: [] };
  const todos = [...new Map([...(docsInteres ?? []), ...(docsNotices ?? [])].map((d) => [d.id, d as Documento])).values()];
  const conCopia = todos.filter((d) => d.path);
  const firmadas = new Map<string, string>();
  if (conCopia.length) {
    const { data: urls } = await supabase.storage.from("adjuntos").createSignedUrls(conCopia.map((d) => d.path!), 3600);
    conCopia.forEach((d, k) => urls?.[k]?.signedUrl && firmadas.set(d.id, urls[k].signedUrl));
  }
  const docs: DocConUrl[] = todos
    .map((d) => ({ ...d, url: firmadas.get(d.id) ?? d.drive_url ?? null, copia: firmadas.has(d.id) }))
    .filter((d) => d.url);
  const anexos: Record<string, DocConUrl[]> = {};
  for (const d of docs) if (d.notice_id) (anexos[d.notice_id] ??= []).push(d);

  const hayReunion = notices.some((n) => ["videollamada", "reunion"].includes(n.canal) || /reuni[oó]n|visita|videollamada/i.test(n.resumen ?? ""));
  const hitosInteres = notices.map((n) => n.hito).filter((h): h is NonNullable<typeof h> => !!h);
  let sugerida = sugerenciaEtapa(i, (gestiones ?? []) as Gestion[], hayReunion, hitosInteres);
  if (i.etapa !== "aterrizado") {
    const { data: aviso } = await supabase
      .from("inbox_items")
      .select("created_at")
      .eq("interest_id", id)
      .eq("resultado->>etapaSugerida", "aterrizado")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (aviso) sugerida = { etapa: "aterrizado", razon: `Un correo registrado el ${fechaCorta(aviso.created_at)} indica que la inversión se concretó. Confirma el monto y la fecha.` };
  }
  const p = puntaje(i, pesos);
  const enEmbudo = i.estatus === "activo" && i.etapa !== "aterrizado";

  return (
    <div className="space-y-4">
      <div className="text-[13px] text-ink-3">
        <Link href="/intereses" className="hover:underline">Intereses</Link> / {i.ref_inicial}
      </div>

      {revisiones.length > 0 && (
        <section className="card p-4 !border-warn/60">
          <h2 className="font-bold text-warn">⚠ El CRM detectó {revisiones.length === 1 ? "un posible error" : `${revisiones.length} posibles errores`} en este interés</h2>
          <p className="text-[12px] text-ink-3 mb-2">Corrígelo con los botones, o marca «Está bien» si no es un error.</p>
          <Revisiones revisiones={revisiones} intereses={((otrosIntereses ?? []) as { id: string; nombre: string }[]).map((x) => ({ id: x.id, nombre: x.nombre }))} puedeEditar={puedeEditar} enFicha />
        </section>
      )}

      <header className="card p-4">
        <div className="flex flex-wrap gap-4 items-start">
          <div className="flex-1 min-w-[280px]">
            <h1 className="text-2xl font-bold leading-tight">{i.nombre}</h1>
            <div className="text-ink-2 text-[13px] mt-1">
              {i.ref_inicial} · {i.rme_nombre ?? "Sin RME"} · {i.pais ?? "País por definir"} · {i.sector ?? "Sector por definir"} · desde {fechaCorta(i.fecha_inicio)}
            </div>
            <div className="flex flex-wrap gap-1.5 mt-3">
              <EtapaChip etapa={i.etapa} estatus={i.estatus} />
              <OrigenChip i={i} />
              <SaludChip i={i} />
              <TurnoChip i={i} />
              {i.plan_mexico && <span className="chip">Plan México</span>}
              <span className="chip" title="Plan de Diplomacia Económica">PDE: {PIPE_NOMBRE[i.pipe_registro] ?? i.pipe_registro}</span>
              {i.etapa === "aterrizado" && (
                <span className={`chip ${i.reconocimiento === "registrado_pde" ? "!bg-good-soft !text-good" : i.reconocimiento === "carta" ? "!bg-warn-soft !text-warn" : ""}`} title="Reconocimiento de la inversión aterrizada en el PDE (requiere carta de la empresa o de la SEDECO)">
                  {RECONOCIMIENTO_NOMBRE[i.reconocimiento ?? "sin_carta"]}
                </span>
              )}
              {i.carpeta_url && <a className="chip hover:underline" href={i.carpeta_url} target="_blank" rel="noreferrer">📁 Carpeta en Drive</a>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px]">
            <div>
              <div className="text-ink-3 text-[12px]">{i.etapa === "aterrizado" ? "Monto aterrizado" : "Monto estimado"}</div>
              <div className="text-xl font-bold num">{mdd(i.etapa === "aterrizado" ? i.monto_aterrizado_usd ?? i.monto_usd : i.monto_usd, "Sin estimar")}</div>
              {i.etapa === "aterrizado" && i.monto_aterrizado_usd && i.monto_usd && i.monto_usd !== i.monto_aterrizado_usd && (
                <div className="text-[11.5px] text-ink-3">Estimado al inicio: {mdd(i.monto_usd)}</div>
              )}
            </div>
            <div title={enEmbudo ? `Cómo se calculó:\n${p.razones.map((r) => `${r.pts > 0 ? "+" : ""}${r.pts}  ${r.texto}`).join("\n")}` : undefined}>
              <div className="text-ink-3 text-[12px]">
                Prioridad calculada {enEmbudo && "ⓘ"} <Link href="/prioridad" className="text-accent hover:underline">método</Link>
              </div>
              <div className="text-xl font-bold num text-accent">{enEmbudo ? p.total : "—"}</div>
            </div>
            <div>
              <div className="text-ink-3 text-[12px]">Turno</div>
              <div className="font-semibold max-w-[220px]">{TURNO_NOMBRE[turno(i)]}</div>
            </div>
            <div>
              <div className="text-ink-3 text-[12px]">{i.etapa === "aterrizado" ? "Fecha de aterrizaje" : "Próxima fecha"}</div>
              <div className="font-semibold">
                {i.etapa === "aterrizado" ? fechaCorta(i.fecha_aterrizaje) : i.proxima_fecha ? `${fechaCorta(i.proxima_fecha)} · ${i.proxima_fecha_motivo ?? ""}` : "—"}
              </div>
            </div>
          </div>
        </div>
        <Resumen interes={i} puedeEditar={puedeEditar} />
        <Etapas interes={i} sugerida={sugerida} historial={historial ?? []} puedeEditar={puedeEditar} />
      </header>

      <datalist id="lista-actores-global">
        {(actores ?? []).filter((a) => !["embajada", "consulado", "oficina"].includes(a.tipo)).map((a) => <option key={a.id} value={a.nombre} />)}
      </datalist>

      {relacionados.size > 0 && (
        <div className="card p-3 text-[13px]">
          <b>Comparte notices con:</b>{" "}
          {[...relacionados].map(([rid, nombre], k) => (
            <span key={rid}>
              {k > 0 && " · "}
              <Link className="hover:underline text-accent" href={`/intereses/${rid}`}>{nombre}</Link>
            </span>
          ))}
        </div>
      )}

      <div className="grid xl:grid-cols-[1.25fr_1fr] gap-4 items-start">
        <div className="space-y-4">
          <LineaTiempo interestId={i.id} notices={notices} anexos={anexos} ediciones={edicionesPor} gestiones={(gestiones ?? []) as Gestion[]} resultados={resultadosPorNotice} puedeEditar={puedeEditar} />
        </div>
        <div className="space-y-4">
          <Logros notices={notices} gestionesConResultado={Object.keys(resultadosPorGestion).length} gestionesTotal={idsGestiones.length} />
          <Documentos interestId={i.id} docs={docs} puedeEditar={puedeEditar} />
          <Personas interestId={i.id} personas={(personas ?? []) as Persona[]} puedeEditar={puedeEditar} />
          <Analisis interestId={i.id} puedeEditar={puedeEditar} />
          <Tareas interestId={i.id} tareas={(tareas ?? []) as Tarea[]} equipo={(equipo ?? []) as Miembro[]} puedeEditar={puedeEditar} />
          <Gestiones interestId={i.id} gestiones={(gestiones ?? []) as Gestion[]} resultados={resultadosPorGestion} actores={actores ?? []} puedeEditar={puedeEditar} />
          <Borrador key={tipoBorrador ?? "base"} tipoInicial={tipoBorrador} interes={i} borradores={borradores ?? []} puedeEditar={puedeEditar} />
          <Datos interes={i} equipo={(equipo ?? []) as Miembro[]} actores={actores ?? []} puedeEditar={puedeEditar} />
          <div id="consolidar" />
          <Consolidar
            actual={i as InteresBreve}
            otros={(otrosIntereses ?? []) as InteresBreve[]}
            compartidos={[...relacionados.keys()]}
            historial={(consolidaciones ?? []) as Consolidacion[]}
            puedeEditar={puedeEditar}
          />
        </div>
      </div>
    </div>
  );
}
