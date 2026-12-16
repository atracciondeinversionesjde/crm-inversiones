import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cargarExpediente, textoExpediente } from "./expediente";
import { hoyISO } from "./formato";
import { EsquemaResumen, estructurado, sistemaResumen } from "./ia";

/** Genera (o regenera) el resumen ejecutivo de un interés y lo guarda. */
export async function generarResumen(sb: SupabaseClient, interestId: string): Promise<string | null> {
  const exp = await cargarExpediente(sb, interestId);
  if (!exp) return null;
  const r = await estructurado({
    esquema: EsquemaResumen,
    sistema: sistemaResumen(hoyISO()),
    contenido: [{ type: "text", text: textoExpediente(exp) }],
    effort: "low",
  });
  const resumen = r.resumen.trim();
  await sb.from("interests").update({ resumen_ejecutivo: resumen, resumen_actualizado_at: new Date().toISOString() }).eq("id", interestId);
  return resumen;
}

/** Igual que generarResumen, pero nunca lanza error (para usarlo después de otra operación). */
export async function intentarResumen(sb: SupabaseClient, interestId: string) {
  try {
    await generarResumen(sb, interestId);
  } catch (e) {
    console.warn("No se pudo actualizar el resumen ejecutivo", interestId, e instanceof Error ? e.message : e);
  }
}
