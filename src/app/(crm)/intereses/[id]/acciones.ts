"use server";
import { revalidatePath } from "next/cache";
import { requiereEditor } from "@/lib/sesion";
import type { Etapa, Estatus, EstatusGestion } from "@/lib/tipos";

function limpiar(v: FormDataEntryValue | null): string | null {
  const s = String(v ?? "").trim();
  return s ? s : null;
}
function lista(v: FormDataEntryValue | null): string[] {
  return String(v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
function numero(v: FormDataEntryValue | null): number | null {
  const s = String(v ?? "").replace(/[$,\s]/g, "");
  if (!s) return null;
  const n = Number(s);
  return isFinite(n) ? n : null;
}

export async function actualizarDatos(id: string, form: FormData) {
  const { supabase, miembro } = await requiereEditor();
  const cambios = {
    nombre: limpiar(form.get("nombre")) ?? "Sin nombre",
    pais: limpiar(form.get("pais")),
    sector: limpiar(form.get("sector")),
    tipo_inversionista: limpiar(form.get("tipo_inversionista")),
    tipos_inversion: lista(form.get("tipos_inversion")),
    monto_usd: numero(form.get("monto_usd")),
    empleos: numero(form.get("empleos")),
    estados_destino: lista(form.get("estados_destino")),
    prioridad_manual: limpiar(form.get("prioridad_manual")),
    plan_mexico: form.get("plan_mexico") === "on",
    pipe_registro: limpiar(form.get("pipe_registro")) ?? "no_registrado",
    descripcion_corta: limpiar(form.get("descripcion_corta")),
    descripcion: limpiar(form.get("descripcion")),
    necesidades: limpiar(form.get("necesidades")),
    ficha_url: limpiar(form.get("ficha_url")),
    carpeta_url: limpiar(form.get("carpeta_url")),
    responsable_id: limpiar(form.get("responsable_id")),
    rme_id: limpiar(form.get("rme_id")),
    proxima_fecha: limpiar(form.get("proxima_fecha")),
    proxima_fecha_motivo: limpiar(form.get("proxima_fecha_motivo")),
    notas_internas: limpiar(form.get("notas_internas")),
    updated_by: miembro.id,
  };
  const { error } = await supabase.from("interests").update(cambios).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath(`/intereses/${id}`);
  return { ok: true };
}

export async function cambiarEtapa(id: string, etapa: Etapa | null, estatus: Estatus | null, motivo: string | null) {
  const { supabase } = await requiereEditor();
  const { error } = await supabase.rpc("cambiar_etapa", { p_interest: id, p_etapa: etapa, p_estatus: estatus, p_motivo: motivo });
  if (error) return { error: error.message };
  revalidatePath(`/intereses/${id}`);
  return { ok: true };
}

export async function agregarTarea(interestId: string | null, form: FormData) {
  const { supabase, miembro } = await requiereEditor();
  const titulo = limpiar(form.get("titulo"));
  if (!titulo) return { error: "Escribe la tarea." };
  const { error } = await supabase.from("tasks").insert({
    interest_id: interestId,
    titulo,
    detalle: limpiar(form.get("detalle")),
    responsable_id: limpiar(form.get("responsable_id")) ?? miembro.id,
    fecha_limite: limpiar(form.get("fecha_limite")),
    origen: limpiar(form.get("origen")) ?? "manual",
    created_by: miembro.id,
  });
  if (error) return { error: error.message };
  if (interestId) revalidatePath(`/intereses/${interestId}`);
  revalidatePath("/semana");
  return { ok: true };
}

export async function cambiarTarea(tareaId: string, estatus: "pendiente" | "hecha" | "cancelada", interestId?: string | null) {
  const { supabase } = await requiereEditor();
  const { error } = await supabase
    .from("tasks")
    .update({ estatus, completed_at: estatus === "pendiente" ? null : new Date().toISOString() })
    .eq("id", tareaId);
  if (error) return { error: error.message };
  if (interestId) revalidatePath(`/intereses/${interestId}`);
  revalidatePath("/semana");
  return { ok: true };
}

export async function agregarGestion(interestId: string, form: FormData) {
  const { supabase } = await requiereEditor();
  const actor = limpiar(form.get("actor"));
  if (!actor) return { error: "Indica a quién se le hizo la gestión." };
  const { error } = await supabase.from("gestiones").insert({
    interest_id: interestId,
    actor,
    descripcion: limpiar(form.get("descripcion")),
    fecha_envio: limpiar(form.get("fecha_envio")),
    estatus: (limpiar(form.get("estatus")) ?? "enviada") as EstatusGestion,
  });
  if (error) return { error: error.message };
  revalidatePath(`/intereses/${interestId}`);
  return { ok: true };
}

export async function cambiarGestion(gestionId: string, interestId: string, estatus: EstatusGestion, notas?: string) {
  const { supabase } = await requiereEditor();
  const respondida = estatus === "respondida" || estatus === "atendida";
  const { error } = await supabase
    .from("gestiones")
    .update({ estatus, ...(respondida ? { fecha_respuesta: new Date().toISOString().slice(0, 10) } : {}), ...(notas ? { notas } : {}) })
    .eq("id", gestionId);
  if (error) return { error: error.message };
  revalidatePath(`/intereses/${interestId}`);
  revalidatePath("/semana");
  return { ok: true };
}

export async function agregarNotice(interestId: string, form: FormData) {
  const { supabase, miembro } = await requiereEditor();
  const numero = limpiar(form.get("numero"));
  if (!numero) return { error: "Indica el número o una etiqueta (p. ej. «Mensaje WA 28-11-2026»)." };
  const refs = String(form.get("refs") ?? "")
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const { data, error } = await supabase
    .from("notices")
    .insert({
      numero,
      fecha: limpiar(form.get("fecha")),
      canal: limpiar(form.get("canal")) ?? "oficio",
      direccion: limpiar(form.get("direccion")) ?? "entrante",
      remitente: limpiar(form.get("remitente")),
      destinatarios: limpiar(form.get("destinatarios")),
      asunto: limpiar(form.get("asunto")),
      resumen: limpiar(form.get("resumen")),
      drive_url: limpiar(form.get("drive_url")),
      refs,
      origen: "manual",
      created_by: miembro.id,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await supabase.from("notice_interests").insert({ notice_id: data.id, interest_id: interestId });
  revalidatePath(`/intereses/${interestId}`);
  return { ok: true };
}

export async function desligarNotice(noticeId: string, interestId: string) {
  const { supabase } = await requiereEditor();
  const { error } = await supabase.from("notice_interests").delete().match({ notice_id: noticeId, interest_id: interestId });
  if (error) return { error: error.message };
  revalidatePath(`/intereses/${interestId}`);
  return { ok: true };
}

export async function guardarBorrador(
  interestId: string,
  d: { tipo: string; para: string; cc: string; asunto: string; cuerpo: string; instrucciones: string },
) {
  const { supabase, miembro } = await requiereEditor();
  const { error } = await supabase.from("drafts").insert({ interest_id: interestId, ...d, created_by: miembro.id });
  if (error) return { error: error.message };
  revalidatePath(`/intereses/${interestId}`);
  return { ok: true };
}
