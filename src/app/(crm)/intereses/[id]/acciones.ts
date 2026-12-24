"use server";
import { revalidatePath } from "next/cache";
import { requiereEditor } from "@/lib/sesion";
import { fechaHora } from "@/lib/formato";
import { intentarResumen } from "@/lib/resumen";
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
    origen_registro: limpiar(form.get("origen_registro")) ?? "interes",
    monto_aterrizado_usd: numero(form.get("monto_aterrizado_usd")),
    fecha_aterrizaje: limpiar(form.get("fecha_aterrizaje")),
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
  const datos = datosNotice(form);
  if (!datos.numero) return { error: "Indica el número o una etiqueta (p. ej. «Mensaje WA 28-11-2026»)." };
  const { data, error } = await supabase
    .from("notices")
    .insert({ ...datos, canal: datos.canal, origen: "manual", created_by: miembro.id })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await supabase.from("notice_interests").insert({ notice_id: data.id, interest_id: interestId });
  const e2 = await guardarResultados(supabase, data.id, interestId, form, miembro.id);
  if (e2) return { error: e2 };
  revalidatePath(`/intereses/${interestId}`);
  return { ok: true };
}

function datosNotice(form: FormData) {
  const direccion = limpiar(form.get("direccion")) ?? "entrante";
  return {
    numero: limpiar(form.get("numero")),
    fecha: limpiar(form.get("fecha")),
    canal: limpiar(form.get("canal")) ?? "oficio",
    direccion,
    remitente: limpiar(form.get("remitente")),
    destinatarios: limpiar(form.get("destinatarios")),
    cc: limpiar(form.get("cc")),
    asunto: limpiar(form.get("asunto")),
    resumen: limpiar(form.get("resumen")),
    drive_url: limpiar(form.get("drive_url")),
    sin_accion: direccion === "entrante" && form.get("sin_accion") === "on",
    hito: limpiar(form.get("hito")),
    refs: String(form.get("refs") ?? "")
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

/** Edita una comunicación de la línea de tiempo; el trigger guarda el historial. */
export async function editarNotice(noticeId: string, interestId: string, form: FormData) {
  const { supabase, miembro } = await requiereEditor();
  const datos = datosNotice(form);
  if (!datos.numero) return { error: "Indica el número o una etiqueta." };
  const { error } = await supabase.rpc("editar_notice", { p_id: noticeId, p_datos: datos, p_motivo: limpiar(form.get("motivo")) });
  if (error) return { error: error.message };
  const e2 = await guardarResultados(supabase, noticeId, interestId, form, miembro.id);
  if (e2) return { error: e2 };
  revalidatePath(`/intereses/${interestId}`);
  return { ok: true };
}

/** Sincroniza qué gestiones de este interés originaron la comunicación (casillas «gestiones»). */
async function guardarResultados(
  supabase: Awaited<ReturnType<typeof requiereEditor>>["supabase"],
  noticeId: string,
  interestId: string,
  form: FormData,
  memberId: string,
): Promise<string | null> {
  if (form.get("gestiones_enviadas") !== "1") return null;
  const elegidas = new Set(form.getAll("gestiones").map(String));
  const { data: ges } = await supabase.from("gestiones").select("id").eq("interest_id", interestId);
  const delInteres = (ges ?? []).map((g) => g.id as string);
  if (!delInteres.length) return null;
  const { data: prev } = await supabase.from("gestion_resultados").select("gestion_id").eq("notice_id", noticeId).in("gestion_id", delInteres);
  const antes = new Set((prev ?? []).map((r) => r.gestion_id as string));
  const quitar = [...antes].filter((g) => !elegidas.has(g));
  const poner = [...elegidas].filter((g) => !antes.has(g) && delInteres.includes(g));
  if (quitar.length) {
    const { error } = await supabase.from("gestion_resultados").delete().eq("notice_id", noticeId).in("gestion_id", quitar);
    if (error) return error.message;
  }
  if (poner.length) {
    const { error } = await supabase.from("gestion_resultados").insert(poner.map((g) => ({ gestion_id: g, notice_id: noticeId, created_by: memberId })));
    if (error) return error.message;
  }
  return null;
}

/** Regresa los campos de una edición a como estaban antes de ella (queda como una edición nueva). */
export async function revertirEdicion(edicionId: string, interestId: string) {
  const { supabase } = await requiereEditor();
  const { data: ed, error: e1 } = await supabase.from("notice_ediciones").select("notice_id, editado_at, cambios").eq("id", edicionId).single();
  if (e1 || !ed) return { error: e1?.message ?? "No se encontró la edición." };
  const antes = Object.fromEntries(Object.entries(ed.cambios as Record<string, { antes: unknown }>).map(([k, v]) => [k, v.antes ?? null]));
  const { error } = await supabase.rpc("editar_notice", { p_id: ed.notice_id, p_datos: antes, p_motivo: `Revierte la edición del ${fechaHora(ed.editado_at)}` });
  if (error) return { error: error.message };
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

// ---------------------------------------------------------------- Personas clave
export async function guardarPersona(
  interestId: string,
  p: { id?: string; nombre: string; organizacion?: string | null; cargo?: string | null; correo?: string | null; telefono?: string | null; notas?: string | null },
) {
  const { supabase } = await requiereEditor();
  if (!p.nombre?.trim()) return { error: "Escribe el nombre." };
  const fila = {
    interest_id: interestId,
    nombre: p.nombre.trim(),
    organizacion: p.organizacion?.trim() || null,
    cargo: p.cargo?.trim() || null,
    correo: p.correo?.trim() || null,
    telefono: p.telefono?.trim() || null,
    notas: p.notas?.trim() || null,
  };
  const { error } = p.id ? await supabase.from("personas").update(fila).eq("id", p.id) : await supabase.from("personas").insert(fila);
  if (error) return { error: error.code === "23505" ? "Esa persona ya está registrada en este interés." : error.message };
  revalidatePath(`/intereses/${interestId}`);
  return { ok: true };
}

export async function borrarPersona(id: string, interestId: string) {
  const { supabase } = await requiereEditor();
  await supabase.from("personas").delete().eq("id", id);
  revalidatePath(`/intereses/${interestId}`);
  return { ok: true };
}

// ---------------------------------------------------------------- Documentos
export async function registrarDocumento(interestId: string, d: { path: string; nombre: string; tipo: string; tamano: number; categoria: string }) {
  const { supabase, miembro } = await requiereEditor();
  if (!d.path.startsWith(`documentos/${interestId}/`)) return { error: "Ruta no válida." };
  const { error } = await supabase.from("documentos").insert({ interest_id: interestId, ...d, created_by: miembro.id });
  if (error) return { error: error.message };
  revalidatePath(`/intereses/${interestId}`);
  return { ok: true };
}

export async function borrarDocumento(id: string, interestId: string) {
  const { supabase } = await requiereEditor();
  const { data } = await supabase.from("documentos").select("path, drive_id").eq("id", id).single();
  await supabase.from("documentos").delete().eq("id", id);
  if (data?.path && !data.drive_id) await supabase.storage.from("adjuntos").remove([data.path]);
  revalidatePath(`/intereses/${interestId}`);
  return { ok: true };
}

export async function marcarAterrizada(id: string, monto: number | null, fecha: string | null, motivo: string | null) {
  const { supabase } = await requiereEditor();
  const { error } = await supabase.rpc("cambiar_etapa", { p_interest: id, p_etapa: "aterrizado", p_estatus: "activo", p_motivo: motivo });
  if (error) return { error: error.message };
  await supabase.from("interests").update({ monto_aterrizado_usd: monto, fecha_aterrizaje: fecha }).eq("id", id);
  revalidatePath(`/intereses/${id}`);
  return { ok: true };
}

/**
 * Consolida dos intereses duplicados: todo lo de `origenId` pasa a `destinoId` y el origen se borra.
 * La función de la base guarda un respaldo completo; después se regenera el resumen ejecutivo.
 */
export async function consolidarIntereses(destinoId: string, origenId: string, motivo: string | null) {
  const { supabase } = await requiereEditor();
  const { data, error } = await supabase.rpc("consolidar_intereses", { p_destino: destinoId, p_origen: origenId, p_motivo: motivo?.trim() || null });
  if (error) return { error: error.message };
  await intentarResumen(supabase, destinoId);
  revalidatePath(`/intereses/${destinoId}`);
  revalidatePath("/intereses");
  return { ok: true, resultado: data as Record<string, unknown> };
}

/** Cambia el estado en el PDE (del interés o de la inversión aterrizada); queda en el historial. */
export async function cambiarPDE(id: string, via: "interes" | "aterrizada", estado: string, motivo: string | null, edicion: string | null) {
  const { supabase } = await requiereEditor();
  if (estado === "rechazado" && !motivo?.trim()) return { error: "Indica el motivo del rechazo." };
  const { error } = await supabase.rpc("cambiar_pde", { p_interest: id, p_via: via, p_estado: estado, p_motivo: motivo?.trim() || null, p_edicion: edicion?.trim() || null });
  if (error) return { error: error.message };
  revalidatePath(`/intereses/${id}`);
  revalidatePath("/");
  revalidatePath("/pde");
  return { ok: true };
}
