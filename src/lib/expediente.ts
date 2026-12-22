import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fechaCorta, fechaRef, mdd } from "./formato";
import { ETAPA_NOMBRE, GESTION_NOMBRE, HITO_NOMBRE, type Gestion, type InterestSummary, type Notice, type Tarea } from "./tipos";

const NUMERO_OFICIAL = /^(ECO\/\d+\/\d{4}|[A-Z]{2,6}(-[A-Z]{2,4})?[-‑ ]?\d{2,6}([-./]\d{2,4})?)/i;

export type Expediente = {
  interes: InterestSummary;
  notices: Notice[]; // de la más antigua a la más reciente
  gestiones: Gestion[];
  tareas: Tarea[];
  rme: { nombre: string; tipo: string; pais: string | null; region: string | null; correo: string | null } | null;
};

export async function cargarExpediente(supabase: SupabaseClient, id: string): Promise<Expediente | null> {
  const { data: i } = await supabase.from("interest_summary").select("*").eq("id", id).maybeSingle<InterestSummary>();
  if (!i) return null;
  i.monto_usd = i.monto_usd == null ? null : Number(i.monto_usd);
  i.monto_aterrizado_usd = i.monto_aterrizado_usd == null ? null : Number(i.monto_aterrizado_usd);
  const [{ data: rel }, { data: gestiones }, { data: tareas }, { data: rme }] = await Promise.all([
    supabase.from("notice_interests").select("notices(*)").eq("interest_id", id),
    supabase.from("gestiones").select("*").eq("interest_id", id),
    supabase.from("tasks").select("*").eq("interest_id", id),
    i.rme_id ? supabase.from("actors").select("nombre, tipo, pais, region, correo").eq("id", i.rme_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const notices = ((rel ?? []) as unknown as { notices: Notice }[])
    .map((r) => r.notices)
    .filter(Boolean)
    .sort((a, b) => (a.fecha ?? "").localeCompare(b.fecha ?? "") || a.created_at.localeCompare(b.created_at));
  return { interes: i, notices, gestiones: (gestiones ?? []) as Gestion[], tareas: (tareas ?? []) as Tarea[], rme: rme ?? null };
}

/** Línea "Ref.:" con los notices oficiales del interés, del más reciente al más antiguo. */
export function lineaRef(notices: Notice[], limite = 14): string {
  const vistos = new Set<string>();
  const items: string[] = [];
  for (const n of [...notices].reverse()) {
    const num = n.numero.trim();
    if (n.canal !== "oficio" || !NUMERO_OFICIAL.test(num)) continue;
    const clave = num.toUpperCase();
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    items.push(`${num} (${fechaRef(n.fecha)})`);
    if (items.length >= limite) break;
  }
  return items.length ? `Ref.: ${items.join("; ")}` : "Ref.: [referencia]";
}

/** Copias sugeridas según la región de la RME (tabla cc_rules) y, para consulados fuera de Norteamérica, la Embajada del país. */
export async function copiasSugeridas(supabase: SupabaseClient, exp: Expediente): Promise<string[]> {
  const cc: string[] = [];
  if (exp.rme?.region) {
    const { data } = await supabase.from("cc_rules").select("cc").eq("region", exp.rme.region).maybeSingle();
    cc.push(...((data?.cc as string[]) ?? []));
  }
  if (exp.rme?.tipo === "consulado" && exp.rme.region !== "america_norte" && exp.rme.pais) {
    const { data } = await supabase.from("actors").select("nombre, correo").eq("tipo", "embajada").eq("pais", exp.rme.pais).maybeSingle();
    if (data) cc.push(data.correo ? `${data.nombre} <${data.correo}>` : data.nombre);
  }
  return [...new Set(cc)];
}

/** Texto del expediente para darle contexto a Claude. */
export function textoExpediente(exp: Expediente): string {
  const i = exp.interes;
  const l: string[] = [];
  l.push(`INTERÉS: ${i.nombre}`);
  l.push(`Referencia inicial: ${i.ref_inicial} · Fecha de inicio: ${fechaCorta(i.fecha_inicio)}`);
  l.push(`RME: ${i.rme_nombre ?? "—"} · País: ${i.pais ?? "—"} · Sector: ${i.sector ?? "—"}`);
  l.push(`Tipo de inversionista: ${i.tipo_inversionista ?? "—"} · Tipo de inversión: ${i.tipos_inversion.join(", ") || "—"}`);
  l.push(`Monto estimado: ${mdd(i.monto_usd, "sin estimar")} · Empleos: ${i.empleos ?? "—"} · Estados de interés: ${i.estados_destino.join(", ") || "—"}`);
  l.push(`Etapa actual: ${ETAPA_NOMBRE[i.etapa]} · Estatus: ${i.estatus}${i.motivo_cierre ? ` (${i.motivo_cierre})` : ""}`);
  if (i.origen_registro === "aterrizaje") l.push("Origen: inversión reportada directamente como aterrizada (sin interés previo registrado).");
  if (i.monto_aterrizado_usd) l.push(`Monto aterrizado: ${mdd(i.monto_aterrizado_usd)}${i.fecha_aterrizaje ? ` (${fechaCorta(i.fecha_aterrizaje)})` : ""}`);
  l.push(`Prioridad marcada por el equipo (informativa, no se usa para priorizar): ${i.prioridad_manual ?? "—"} · Alineado a Plan México: ${i.plan_mexico ? "sí" : "no"} · Registro en el PDE: ${i.pipe_registro}`);
  l.push(`Días sin novedades: ${i.dias_sin_novedad ?? "—"} · Próxima fecha: ${i.proxima_fecha ? `${fechaCorta(i.proxima_fecha)} (${i.proxima_fecha_motivo ?? ""})` : "—"}`);
  if (i.descripcion_corta) l.push(`\nDescripción estratégica: ${i.descripcion_corta}`);
  if (i.descripcion) l.push(`Descripción: ${i.descripcion}`);
  if (i.necesidades) l.push(`Necesidades: ${i.necesidades}`);
  if (i.notas_internas) l.push(`Notas internas: ${i.notas_internas}`);

  l.push(`\nHISTORIAL DE COMUNICACIONES (de la más antigua a la más reciente):`);
  for (const n of exp.notices) {
    const dir =
      n.direccion === "saliente" ? "ENVIADO por la JDE"
      : n.direccion === "interno" ? "NOTA INTERNA"
      : n.direccion === "terceros" ? "ENTRE TERCEROS (derivado de gestiones de la JDE; no requiere respuesta de la JDE)"
      : n.sin_accion ? "RECIBIDO (solo informativo)"
      : "RECIBIDO";
    const reg = n.origen !== "importacion" && n.created_at && n.created_at.slice(0, 10) !== n.fecha ? ` (registrado en el CRM el ${fechaCorta(n.created_at)})` : "";
    l.push(`- ${n.numero} | ${fechaCorta(n.fecha)}${reg} | ${dir} | ${n.canal} | ${n.remitente ?? "?"} → ${n.destinatarios ?? "?"}${n.cc ? ` | CC: ${n.cc}` : ""}`);
    if (n.asunto) l.push(`  Asunto: ${n.asunto}`);
    if (n.resumen) l.push(`  ${n.resumen.replace(/\s+/g, " ").trim()}`);
    if (n.hito) l.push(`  LOGRO: ${HITO_NOMBRE[n.hito] ?? n.hito}`);
  }
  if (exp.gestiones.length) {
    l.push(`\nGESTIONES DE VINCULACIÓN:`);
    for (const g of exp.gestiones)
      l.push(`- ${g.actor} | enviada ${fechaCorta(g.fecha_envio)} | ${GESTION_NOMBRE[g.estatus]}${g.fecha_respuesta ? ` (${fechaCorta(g.fecha_respuesta)})` : ""} | ${(g.descripcion ?? "").replace(/\s+/g, " ").slice(0, 300)}`);
  }
  const pend = exp.tareas.filter((t) => t.estatus === "pendiente");
  if (pend.length) {
    l.push(`\nTAREAS PENDIENTES:`);
    for (const t of pend) l.push(`- ${t.titulo}${t.fecha_limite ? ` (vence ${fechaCorta(t.fecha_limite)})` : ""}`);
  }
  return l.join("\n");
}
