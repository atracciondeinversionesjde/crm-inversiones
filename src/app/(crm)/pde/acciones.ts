"use server";
import { revalidatePath } from "next/cache";
import { requiereEditor } from "@/lib/sesion";

export type FilaCorte = { id: string; via: "interes" | "aterrizada"; resultado: "publicado" | "rechazado" | "pendiente"; motivo?: string };

/** Corte de una edición publicada del PDE: lo publicado pasa a registrado; lo rechazado, con su motivo. */
export async function aplicarCorte(edicion: string, filas: FilaCorte[]): Promise<{ ok: true; registrados: number; rechazados: number } | { error: string }> {
  const { supabase } = await requiereEditor();
  const ed = edicion.trim();
  if (!ed) return { error: "Escribe el nombre de la edición del PDE (p. ej. «PDE ene–feb 2027»)." };
  const faltaMotivo = filas.find((f) => f.resultado === "rechazado" && !f.motivo?.trim());
  if (faltaMotivo) return { error: "Indica el motivo de cada rechazo." };
  let registrados = 0, rechazados = 0;
  for (const f of filas) {
    if (f.resultado === "pendiente") continue;
    const estado = f.resultado === "publicado" ? (f.via === "interes" ? "aprobado" : "registrado_pde") : "rechazado";
    const { error } = await supabase.rpc("cambiar_pde", {
      p_interest: f.id,
      p_via: f.via,
      p_estado: estado,
      p_motivo: f.resultado === "rechazado" ? f.motivo!.trim() : `Publicado en ${ed}`,
      p_edicion: ed,
    });
    if (error) return { error: error.message };
    if (f.resultado === "publicado") registrados++;
    else rechazados++;
  }
  revalidatePath("/pde");
  revalidatePath("/");
  return { ok: true, registrados, rechazados };
}
