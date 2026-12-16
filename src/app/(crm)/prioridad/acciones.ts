"use server";
import { revalidatePath } from "next/cache";
import { PESOS_PREDETERMINADOS } from "@/lib/reglas";
import { requiereAdmin } from "@/lib/sesion";

/** Guarda los pesos de la prioridad. Solo administradores. */
export async function guardarPesos(pesos: Record<string, number>) {
  const { supabase, miembro } = await requiereAdmin();
  const validos = Object.keys(PESOS_PREDETERMINADOS);
  const limpio = Object.fromEntries(Object.entries(pesos).filter(([k, v]) => validos.includes(k) && typeof v === "number" && isFinite(v)));
  const { error } = await supabase.from("ajustes").upsert({ clave: "pesos_prioridad", valor: limpio, updated_at: new Date().toISOString(), updated_by: miembro.id });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true as const };
}
