import Link from "next/link";
import { notFound } from "next/navigation";
import { EtapaChip, PrioridadChip, SaludChip, TurnoChip } from "@/components/Chips";
import { fechaCorta, mdd } from "@/lib/formato";
import { puntaje, sugerenciaEtapa, TURNO_NOMBRE, turno } from "@/lib/reglas";
import { sesion } from "@/lib/sesion";
import { PIPE_NOMBRE, type Gestion, type InterestSummary, type Miembro, type Notice, type Tarea } from "@/lib/tipos";
import { Analisis } from "./Analisis";
import { Borrador } from "./Borrador";
import { Datos } from "./Datos";
import { Etapas } from "./Etapas";
import { Gestiones } from "./Gestiones";
import { LineaTiempo } from "./LineaTiempo";
import { Tareas } from "./Tareas";

export default async function Ficha({ params, searchParams }: PageProps<"/intereses/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const tipoBorrador = typeof sp.borrador === "string" ? sp.borrador : null;
  const { supabase, puedeEditar } = await sesion();

  const { data: i } = await supabase.from("interest_summary").select("*").eq("id", id).maybeSingle<InterestSummary>();
  if (!i) notFound();
  i.monto_usd = i.monto_usd == null ? null : Number(i.monto_usd);

  const [{ data: rel }, { data: gestiones }, { data: tareas }, { data: historial }, { data: equipo }, { data: actores }, { data: borradores }] =
    await Promise.all([
      supabase.from("notice_interests").select("notices(*, team_members(iniciales))").eq("interest_id", id),
      supabase.from("gestiones").select("*").eq("interest_id", id).order("fecha_envio", { ascending: false }),
      supabase.from("tasks").select("*").eq("interest_id", id).order("created_at", { ascending: false }),
      supabase.from("stage_history").select("*, team_members(iniciales)").eq("interest_id", id).order("changed_at", { ascending: false }),
      supabase.from("team_members").select("*").eq("activo", true).order("nombre"),
      supabase.from("actors").select("id, nombre, tipo").order("nombre"),
      supabase.from("drafts").select("*").eq("interest_id", id).order("created_at", { ascending: false }).limit(10),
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
  const relacionados = new Map<string, string>();
  for (const h of (hermanos ?? []) as unknown as { interests: { id: string; nombre: string } }[]) if (h.interests) relacionados.set(h.interests.id, h.interests.nombre);

  // Anexos de cada notice, con enlaces temporales de descarga
  const anexos: Record<string, { nombre: string; url: string; tipo: string | null }[]> = {};
  if (ids.length) {
    const { data: files } = await supabase.from("notice_files").select("notice_id, path, nombre, tipo").in("notice_id", ids).order("created_at");
    if (files?.length) {
      const { data: urls } = await supabase.storage.from("adjuntos").createSignedUrls(files.map((f) => f.path), 3600);
      files.forEach((f, k) => {
        const url = urls?.[k]?.signedUrl;
        if (url) (anexos[f.notice_id] ??= []).push({ nombre: f.nombre, url, tipo: f.tipo });
      });
    }
  }

  const hayReunion = notices.some((n) => ["videollamada", "reunion"].includes(n.canal) || /reuni[oó]n|visita|videollamada/i.test(n.resumen ?? ""));
  const sugerida = sugerenciaEtapa(i, (gestiones ?? []) as Gestion[], hayReunion);
  const p = puntaje(i);

  return (
    <div className="space-y-4">
      <div className="text-[13px] text-ink-3">
        <Link href="/intereses" className="hover:underline">Intereses</Link> / {i.ref_inicial}
      </div>

      <header className="card p-4">
        <div className="flex flex-wrap gap-4 items-start">
          <div className="flex-1 min-w-[280px]">
            <h1 className="text-2xl font-bold leading-tight">{i.nombre}</h1>
            <div className="text-ink-2 text-[13px] mt-1">
              {i.ref_inicial} · {i.rme_nombre ?? "Sin RME"} · {i.pais ?? "País por definir"} · {i.sector ?? "Sector por definir"} · desde {fechaCorta(i.fecha_inicio)}
            </div>
            {i.descripcion_corta && <p className="mt-2 text-[13.5px] max-w-3xl">{i.descripcion_corta}</p>}
            <div className="flex flex-wrap gap-1.5 mt-3">
              <EtapaChip etapa={i.etapa} estatus={i.estatus} />
              <PrioridadChip p={i.prioridad_manual} />
              <SaludChip i={i} />
              <TurnoChip i={i} />
              {i.plan_mexico && <span className="chip">Plan México</span>}
              <span className="chip">PIPE: {PIPE_NOMBRE[i.pipe_registro] ?? i.pipe_registro}</span>
              {i.ficha_url && <a className="chip hover:underline" href={i.ficha_url} target="_blank" rel="noreferrer">📄 Ficha</a>}
              {i.carpeta_url && <a className="chip hover:underline" href={i.carpeta_url} target="_blank" rel="noreferrer">📁 Carpeta</a>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px]">
            <div>
              <div className="text-ink-3 text-[12px]">Monto estimado</div>
              <div className="text-xl font-bold num">{mdd(i.monto_usd, "Sin estimar")}</div>
            </div>
            <div title={p.razones.map((r) => `${r.pts > 0 ? "+" : ""}${r.pts} ${r.texto}`).join("\n")}>
              <div className="text-ink-3 text-[12px]">Prioridad calculada ⓘ</div>
              <div className="text-xl font-bold num text-accent">{i.estatus === "activo" ? p.total : "—"}</div>
            </div>
            <div>
              <div className="text-ink-3 text-[12px]">Turno</div>
              <div className="font-semibold">{TURNO_NOMBRE[turno(i)]}</div>
            </div>
            <div>
              <div className="text-ink-3 text-[12px]">Próxima fecha</div>
              <div className="font-semibold">{i.proxima_fecha ? `${fechaCorta(i.proxima_fecha)} · ${i.proxima_fecha_motivo ?? ""}` : "—"}</div>
            </div>
          </div>
        </div>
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
          <LineaTiempo interestId={i.id} notices={notices} anexos={anexos} puedeEditar={puedeEditar} />
        </div>
        <div className="space-y-4">
          <Analisis interestId={i.id} puedeEditar={puedeEditar} />
          <Tareas interestId={i.id} tareas={(tareas ?? []) as Tarea[]} equipo={(equipo ?? []) as Miembro[]} puedeEditar={puedeEditar} />
          <Gestiones interestId={i.id} gestiones={(gestiones ?? []) as Gestion[]} actores={actores ?? []} puedeEditar={puedeEditar} />
          <Borrador key={tipoBorrador ?? "base"} tipoInicial={tipoBorrador} interes={i} borradores={borradores ?? []} puedeEditar={puedeEditar} />
          <Datos interes={i} equipo={(equipo ?? []) as Miembro[]} actores={actores ?? []} puedeEditar={puedeEditar} />
        </div>
      </div>
    </div>
  );
}
