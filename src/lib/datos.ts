import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PESOS_PREDETERMINADOS, type Pesos } from "./reglas";
import type { Gestion, InterestSummary, Tarea } from "./tipos";

export async function cargarIntereses(supabase: SupabaseClient): Promise<InterestSummary[]> {
  const { data, error } = await supabase.from("interest_summary").select("*").order("nombre");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    ...r,
    monto_usd: r.monto_usd == null ? null : Number(r.monto_usd),
    monto_aterrizado_usd: r.monto_aterrizado_usd == null ? null : Number(r.monto_aterrizado_usd),
  })) as InterestSummary[];
}

export async function cargarGestiones(supabase: SupabaseClient): Promise<Gestion[]> {
  const { data, error } = await supabase.from("gestiones").select("*");
  if (error) throw new Error(error.message);
  return (data ?? []) as Gestion[];
}

export async function cargarTareas(supabase: SupabaseClient): Promise<Tarea[]> {
  const { data, error } = await supabase.from("tasks").select("*");
  if (error) throw new Error(error.message);
  return (data ?? []) as Tarea[];
}

/** Pesos de la prioridad (editables en Administración). */
export async function cargarPesos(supabase: SupabaseClient): Promise<Pesos> {
  const { data } = await supabase.from("ajustes").select("valor").eq("clave", "pesos_prioridad").maybeSingle();
  return { ...PESOS_PREDETERMINADOS, ...((data?.valor as Partial<Pesos>) ?? {}) };
}
