"use server";
import { sesion } from "@/lib/sesion";

/** Borra una consulta del historial. La base solo lo permite a quien la hizo o a un administrador. */
export async function borrarConsulta(id: string) {
  const { supabase } = await sesion();
  const { data, error } = await supabase.from("consultas").delete().eq("id", id).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Solo quien hizo la pregunta o un administrador puede borrarla." };
  return { ok: true as const };
}
