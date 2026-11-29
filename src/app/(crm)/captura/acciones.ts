"use server";
import { revalidatePath } from "next/cache";
import { requiereEditor } from "@/lib/sesion";
import type { Etapa, Estatus } from "@/lib/tipos";

export type NoticeAplicar = {
  incluir: boolean;
  existenteId?: string | null;
  numero: string;
  fecha: string | null;
  canal: string;
  direccion: string;
  remitente: string | null;
  destinatarios: string | null;
  asunto: string | null;
  resumen: string;
  refs: string[];
};

export type Aplicacion = {
  inboxId: string;
  destino: { modo: "existente"; interestId: string } | { modo: "nuevo"; ref_inicial: string };
  datos: {
    nombre?: string | null;
    pais?: string | null;
    sector?: string | null;
    tipo_inversionista?: string | null;
    tipos_inversion?: string[];
    monto_usd?: number | null;
    empleos?: number | null;
    estados_destino?: string[];
    descripcion_corta?: string | null;
    necesidades?: string | null;
    plan_mexico?: boolean | null;
    rme?: string | null;
    proxima_fecha?: string | null;
    proxima_fecha_motivo?: string | null;
  };
  actualizarDatos: boolean;
  notices: NoticeAplicar[];
  etapa: { etapa: Etapa; estatus: Estatus; motivo: string } | null;
  tareas: string[];
  gestiones: { actor: string; descripcion: string; estatus: string }[];
  archivos: { path: string; nombre: string; tipo: string }[];
};

const vacio = (v: unknown) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

export async function aplicarCaptura(a: Aplicacion): Promise<{ ok: true; interestId: string } | { error: string }> {
  const { supabase, miembro } = await requiereEditor();

  // RME por nombre (si viene)
  let rmeId: string | null = null;
  if (a.datos.rme) {
    const { data } = await supabase.from("actors").select("id").ilike("nombre", a.datos.rme.trim()).maybeSingle();
    rmeId = data?.id ?? null;
  }

  // 1) Interés destino
  let interestId: string;
  const campos = {
    nombre: a.datos.nombre,
    pais: a.datos.pais,
    sector: a.datos.sector,
    tipo_inversionista: a.datos.tipo_inversionista,
    tipos_inversion: a.datos.tipos_inversion,
    monto_usd: a.datos.monto_usd,
    empleos: a.datos.empleos,
    estados_destino: a.datos.estados_destino,
    descripcion_corta: a.datos.descripcion_corta,
    necesidades: a.datos.necesidades,
    plan_mexico: a.datos.plan_mexico ?? undefined,
    proxima_fecha: a.datos.proxima_fecha,
    proxima_fecha_motivo: a.datos.proxima_fecha_motivo,
    ...(rmeId ? { rme_id: rmeId } : {}),
  };
  const limpios = Object.fromEntries(Object.entries(campos).filter(([, v]) => !vacio(v)));

  if (a.destino.modo === "nuevo") {
    const ref = a.destino.ref_inicial.trim();
    if (!ref) return { error: "Indica la referencia del notice inicial." };
    const { data: ya } = await supabase.from("interests").select("id").eq("ref_inicial", ref).maybeSingle();
    if (ya) return { error: `Ya existe un interés con la referencia ${ref}.` };
    const primera = a.notices.filter((n) => n.incluir).map((n) => n.fecha).filter(Boolean).sort()[0] ?? null;
    const { data, error } = await supabase
      .from("interests")
      .insert({
        ref_inicial: ref,
        fecha_inicio: primera,
        responsable_id: miembro.id,
        updated_by: miembro.id,
        ...limpios,
        nombre: a.datos.nombre?.trim() || ref,
      })
      .select("id")
      .single();
    if (error) return { error: error.message };
    interestId = data.id;
  } else {
    interestId = a.destino.interestId;
    if (a.actualizarDatos && Object.keys(limpios).length) {
      const { error } = await supabase.from("interests").update({ ...limpios, updated_by: miembro.id }).eq("id", interestId);
      if (error) return { error: error.message };
    }
  }

  // 2) Notices
  let primerNoticeId: string | null = null;
  for (const n of a.notices.filter((x) => x.incluir)) {
    let noticeId: string | null = n.existenteId ?? null;
    if (!noticeId) {
      const archivoPath: string | null = primerNoticeId ? null : (a.archivos[0]?.path ?? null);
      const { data, error }: { data: { id: string } | null; error: { message: string } | null } = await supabase
        .from("notices")
        .insert({
          numero: n.numero,
          fecha: n.fecha || null,
          canal: n.canal,
          direccion: n.direccion,
          remitente: n.remitente,
          destinatarios: n.destinatarios,
          asunto: n.asunto,
          resumen: n.resumen,
          refs: n.refs,
          origen: a.archivos.some((f) => f.tipo === "application/pdf") ? "pdf" : a.archivos.length ? "imagen" : "texto",
          archivo_path: archivoPath,
          created_by: miembro.id,
        })
        .select("id")
        .single();
      if (error || !data) return { error: error?.message ?? "No se pudo guardar el notice" };
      noticeId = data.id;
    }
    primerNoticeId ??= noticeId;
    await supabase.from("notice_interests").upsert({ notice_id: noticeId, interest_id: interestId }, { onConflict: "notice_id,interest_id", ignoreDuplicates: true });
  }

  // 3) Etapa / estatus
  if (a.etapa) {
    const { error } = await supabase.rpc("cambiar_etapa", { p_interest: interestId, p_etapa: a.etapa.etapa, p_estatus: a.etapa.estatus, p_motivo: a.etapa.motivo });
    if (error) return { error: error.message };
  }

  // 4) Tareas y gestiones
  if (a.tareas.length)
    await supabase.from("tasks").insert(a.tareas.map((t) => ({ interest_id: interestId, titulo: t, origen: "sugerida", responsable_id: miembro.id, created_by: miembro.id })));
  if (a.gestiones.length)
    await supabase.from("gestiones").insert(
      a.gestiones.map((g) => ({
        interest_id: interestId,
        actor: g.actor,
        descripcion: g.descripcion,
        estatus: g.estatus,
        fecha_envio: a.notices.find((n) => n.incluir)?.fecha ?? null,
        notice_salida_id: primerNoticeId,
      })),
    );

  await supabase.from("inbox_items").update({ estatus: "procesado", interest_id: interestId, processed_at: new Date().toISOString() }).eq("id", a.inboxId);
  revalidatePath("/", "layout");
  return { ok: true, interestId };
}

export async function descartarCaptura(inboxId: string) {
  const { supabase } = await requiereEditor();
  await supabase.from("inbox_items").update({ estatus: "descartado", processed_at: new Date().toISOString() }).eq("id", inboxId);
  revalidatePath("/captura");
}
