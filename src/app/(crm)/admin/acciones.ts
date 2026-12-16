"use server";
import { revalidatePath } from "next/cache";
import { requiereAdmin } from "@/lib/sesion";

const ok = () => {
  revalidatePath("/admin");
  return { ok: true as const };
};

export async function agregarMiembro(form: FormData) {
  const { supabase } = await requiereAdmin();
  const nombre = String(form.get("nombre") ?? "").trim();
  const iniciales = String(form.get("iniciales") ?? "").trim().toUpperCase();
  const rol = String(form.get("rol") ?? "editor");
  const correo = String(form.get("correo") ?? "").trim().toLowerCase();
  if (!nombre || !iniciales) return { error: "Nombre e iniciales son obligatorios." };
  const { data, error } = await supabase.from("team_members").insert({ nombre, iniciales, rol, cargo: String(form.get("cargo") ?? "").trim() || null }).select("id").single();
  if (error) return { error: error.message };
  if (correo) {
    const r = await supabase.from("allowed_emails").insert({ email: correo, member_id: data.id });
    if (r.error) return { error: r.error.message };
  }
  return ok();
}

export async function actualizarMiembro(id: string, cambios: { rol?: string; activo?: boolean; nombre?: string; cargo?: string | null }) {
  const { supabase, miembro } = await requiereAdmin();
  if (id === miembro.id && (cambios.activo === false || (cambios.rol && cambios.rol !== "admin")))
    return { error: "No puedes quitarte a ti mismo el acceso de administrador." };
  const { error } = await supabase.from("team_members").update(cambios).eq("id", id);
  return error ? { error: error.message } : ok();
}

export async function agregarCorreo(memberId: string, correo: string) {
  const { supabase } = await requiereAdmin();
  const email = correo.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Correo no válido." };
  const { error } = await supabase.from("allowed_emails").insert({ email, member_id: memberId });
  return error ? { error: error.code === "23505" ? "Ese correo ya está autorizado." : error.message } : ok();
}

export async function quitarCorreo(email: string) {
  const { supabase, user } = await requiereAdmin();
  if (email === user.email?.toLowerCase()) return { error: "No puedes quitar el correo con el que tienes la sesión abierta." };
  const { error } = await supabase.from("allowed_emails").delete().eq("email", email);
  return error ? { error: error.message } : ok();
}

export async function actualizarActor(id: string, cambios: { correo?: string | null; region?: string | null; prefijo_ref?: string | null; pais?: string | null }) {
  const { supabase } = await requiereAdmin();
  const { error } = await supabase.from("actors").update(cambios).eq("id", id);
  return error ? { error: error.message } : ok();
}

export async function agregarActor(form: FormData) {
  const { supabase } = await requiereAdmin();
  const nombre = String(form.get("nombre") ?? "").trim();
  if (!nombre) return { error: "Escribe el nombre." };
  const { error } = await supabase.from("actors").insert({
    nombre,
    tipo: String(form.get("tipo") ?? "otro"),
    correo: String(form.get("correo") ?? "").trim() || null,
    region: String(form.get("region") ?? "") || null,
    prefijo_ref: String(form.get("prefijo_ref") ?? "").trim().toUpperCase() || null,
  });
  return error ? { error: error.message } : ok();
}

export async function actualizarCC(region: string, cc: string) {
  const { supabase } = await requiereAdmin();
  const lista = cc.split(/\n|;/).map((s) => s.trim()).filter(Boolean);
  const { error } = await supabase.from("cc_rules").update({ cc: lista }).eq("region", region);
  return error ? { error: error.message } : ok();
}

// ---------------------------------------------------------------- Contactos (varios por organización)
export async function guardarContacto(c: { id?: string; actor_id: string; nombre: string; puesto?: string; correo?: string; telefono?: string; notas?: string }) {
  const { supabase } = await requiereAdmin();
  if (!c.nombre?.trim()) return { error: "Escribe el nombre." };
  const fila = {
    actor_id: c.actor_id,
    nombre: c.nombre.trim(),
    puesto: c.puesto?.trim() || null,
    correo: c.correo?.trim().toLowerCase() || null,
    telefono: c.telefono?.trim() || null,
    notas: c.notas?.trim() || null,
  };
  const { error } = c.id ? await supabase.from("contactos").update(fila).eq("id", c.id) : await supabase.from("contactos").insert(fila);
  if (error) return { error: error.code === "23505" ? "Ese correo ya está en el directorio." : error.message };
  return ok();
}

export async function borrarContacto(id: string) {
  const { supabase } = await requiereAdmin();
  const { error } = await supabase.from("contactos").delete().eq("id", id);
  return error ? { error: error.message } : ok();
}

// ---------------------------------------------------------------- Pesos de la prioridad
export async function guardarPesos(pesos: Record<string, number>) {
  const { supabase, miembro } = await requiereAdmin();
  const limpio = Object.fromEntries(Object.entries(pesos).filter(([, v]) => typeof v === "number" && isFinite(v)));
  const { error } = await supabase.from("ajustes").upsert({ clave: "pesos_prioridad", valor: limpio, updated_at: new Date().toISOString(), updated_by: miembro.id });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true as const };
}
