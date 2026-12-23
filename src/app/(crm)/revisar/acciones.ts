"use server";
import { revalidatePath } from "next/cache";
import { requiereEditor } from "@/lib/sesion";
import { EsquemaAuditoria, estructurado, sistemaAuditoria } from "@/lib/ia";
import type { Revision } from "@/lib/revision";

type Sb = Awaited<ReturnType<typeof requiereEditor>>["supabase"];

async function cerrar(sb: Sb, r: Revision, estado: "descartada" | "resuelta", memberId: string, nota?: string | null) {
  const { error } = await sb.from("revisiones").upsert(
    {
      clave: r.clave,
      tipo: r.tipo,
      origen: r.origen,
      estado,
      interest_id: r.interestId,
      notice_id: r.noticeId,
      titulo: r.titulo.slice(0, 500),
      detalle: r.detalle?.slice(0, 2000) ?? null,
      sugerencia: r.sugerencia,
      cerrada_por: memberId,
      cerrada_at: new Date().toISOString(),
      nota: nota ?? null,
    },
    { onConflict: "clave" },
  );
  return error?.message ?? null;
}

function revalidar(...ids: (string | null | undefined)[]) {
  revalidatePath("/revisar");
  revalidatePath("/");
  for (const id of ids) if (id) revalidatePath(`/intereses/${id}`);
}

/** «Está bien»: el hallazgo no es un error y no vuelve a aparecer. */
export async function descartarRevision(r: Revision, nota?: string) {
  const { supabase, miembro } = await requiereEditor();
  const e = await cerrar(supabase, r, "descartada", miembro.id, nota);
  if (e) return { error: e };
  revalidar(r.interestId);
  return { ok: true };
}

/** Mueve una comunicación (y sus anexos) de un interés a otro. */
async function mover(sb: Sb, noticeId: string, de: string, a: string) {
  const { data: ya } = await sb.from("notice_interests").select("notice_id").eq("notice_id", noticeId).eq("interest_id", a).maybeSingle();
  const q = ya
    ? sb.from("notice_interests").delete().eq("notice_id", noticeId).eq("interest_id", de)
    : sb.from("notice_interests").update({ interest_id: a }).eq("notice_id", noticeId).eq("interest_id", de);
  const { error } = await q;
  if (error) return error.message;
  await sb.from("documentos").update({ interest_id: a }).eq("notice_id", noticeId).eq("interest_id", de);
  await sb.from("personas").update({ interest_id: a }).eq("fuente_notice_id", noticeId).eq("interest_id", de);
  await sb.from("gestiones").update({ interest_id: a }).eq("notice_salida_id", noticeId).eq("interest_id", de);
  return null;
}

export async function moverComunicacion(r: Revision, aInteres: string) {
  const { supabase, miembro } = await requiereEditor();
  if (!r.noticeId || !r.interestId) return { error: "Falta la comunicación o el interés." };
  if (aInteres === r.interestId) return { error: "Elige un interés distinto." };
  const e = await mover(supabase, r.noticeId, r.interestId, aInteres);
  if (e) return { error: e };
  await cerrar(supabase, r, "resuelta", miembro.id, `Se movió al interés ${aInteres}`);
  const { intentarResumen } = await import("@/lib/resumen");
  await Promise.allSettled([intentarResumen(supabase, r.interestId), intentarResumen(supabase, aInteres)]);
  revalidar(r.interestId, aInteres);
  return { ok: true, interestId: aInteres };
}

/** Crea un interés nuevo a partir de la comunicación y la mueve ahí. */
export async function crearInteresDesdeComunicacion(r: Revision, nombre: string) {
  const { supabase, miembro } = await requiereEditor();
  const limpio = nombre.trim();
  if (!r.noticeId || !r.interestId) return { error: "Falta la comunicación o el interés." };
  if (!limpio) return { error: "Escribe el nombre de la empresa." };
  const { data: n } = await supabase.from("notices").select("numero, fecha, remitente").eq("id", r.noticeId).single();
  let rmeId: string | null = null;
  if (n?.remitente) {
    const { data: a } = await supabase.from("actors").select("id").ilike("nombre", n.remitente.trim()).maybeSingle();
    rmeId = a?.id ?? null;
  }
  const { data: nuevo, error } = await supabase
    .from("interests")
    .insert({
      nombre: limpio,
      ref_inicial: n?.numero ?? null,
      fecha_inicio: n?.fecha ?? null,
      rme_id: rmeId,
      etapa: "identificado",
      estatus: "activo",
      pipe_registro: "no_registrado",
      origen_registro: "interes",
      updated_by: miembro.id,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  const e = await mover(supabase, r.noticeId, r.interestId, nuevo.id);
  if (e) return { error: e };
  await cerrar(supabase, r, "resuelta", miembro.id, `Se creó el interés «${limpio}»`);
  revalidar(r.interestId, nuevo.id);
  return { ok: true, interestId: nuevo.id as string };
}

/** La IA relee lo registrado en los últimos días y deja sus hallazgos como revisiones pendientes. */
export async function auditoriaIA(dias = 7): Promise<{ ok: true; revisadas: number; hallazgos: number } | { error: string }> {
  const { supabase, miembro } = await requiereEditor();
  const desde = new Date(Date.now() - dias * 86400000).toISOString();
  const { data } = await supabase
    .from("notices")
    .select("id, numero, fecha, direccion, remitente, destinatarios, asunto, resumen, notice_interests(interest_id, interests(id, nombre))")
    .gte("created_at", desde)
    .order("created_at")
    .limit(200);
  const filas = ((data ?? []) as unknown as {
    id: string; numero: string; fecha: string | null; direccion: string; remitente: string | null; destinatarios: string | null; asunto: string | null; resumen: string | null;
    notice_interests: { interest_id: string; interests: { id: string; nombre: string } | null }[];
  }[]).filter((n) => n.notice_interests.length);
  if (!filas.length) return { ok: true, revisadas: 0, hallazgos: 0 };
  const texto = filas
    .map((n) => `- ${n.numero} | ${n.fecha ?? "sin fecha"} | ${n.direccion} | ${n.remitente ?? "?"} → ${n.destinatarios ?? "?"} | ligada a: ${n.notice_interests.map((x) => x.interests?.nombre).join("; ")}\n  Asunto: ${n.asunto ?? ""}\n  ${(n.resumen ?? "").replace(/\s+/g, " ").slice(0, 900)}`)
    .join("\n");
  let r;
  try {
    r = await estructurado({ esquema: EsquemaAuditoria, sistema: sistemaAuditoria(), contenido: [{ type: "text", text: `Comunicaciones registradas en los últimos ${dias} días:\n${texto}` }], effort: "medium" });
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  const { data: ints } = await supabase.from("interests").select("id, nombre");
  const porNombre = new Map((ints ?? []).map((i) => [String(i.nombre).toLowerCase().trim(), i.id as string]));
  let n = 0;
  for (const h of r.hallazgos) {
    const fila = filas.find((x) => x.numero.trim().toLowerCase() === h.numero.trim().toLowerCase());
    if (!fila) continue;
    const ligado = fila.notice_interests.find((x) => x.interests?.nombre.toLowerCase().trim() === h.interes.toLowerCase().trim()) ?? fila.notice_interests[0];
    const sugerido = h.empresa_correcta ? porNombre.get(h.empresa_correcta.toLowerCase().trim()) : undefined;
    const { error } = await supabase.from("revisiones").insert({
      clave: `ia|${fila.id}|${ligado.interest_id}`,
      tipo: "ia",
      origen: "ia",
      interest_id: ligado.interest_id,
      notice_id: fila.id,
      titulo: `${fila.numero} (${ligado.interests?.nombre ?? ""}): ${h.problema}`.slice(0, 500),
      detalle: (fila.resumen ?? "").slice(0, 600),
      sugerencia: h.empresa_correcta ? { empresa: h.empresa_correcta, ...(sugerido ? { interestId: sugerido, nombre: h.empresa_correcta } : {}) } : null,
      created_by: miembro.id,
    });
    if (!error) n++; // si ya existía (misma clave), no se duplica
  }
  revalidar();
  return { ok: true, revisadas: filas.length, hallazgos: n };
}
