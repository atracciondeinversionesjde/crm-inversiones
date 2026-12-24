"use server";
import { revalidatePath } from "next/cache";
import { aplicarAlCRM, ErrorAplicar, type Aplicacion as AplicacionBase } from "@/lib/aplicar";
import { requiereEditor } from "@/lib/sesion";

export type { NoticeAplicar } from "@/lib/aplicar";
export type Aplicacion = Omit<AplicacionBase, "origen"> & { inboxId: string; origen?: AplicacionBase["origen"] };

export async function aplicarCaptura(a: Aplicacion): Promise<{ ok: true; interestId: string } | { error: string }> {
  const { supabase, miembro } = await requiereEditor();
  try {
    const { inboxId, ...resto } = a;
    const origen = resto.origen ?? (a.archivos.some((f) => f.tipo === "application/pdf") ? "pdf" : a.archivos.length ? "imagen" : "texto");
    const r = await aplicarAlCRM(
      supabase,
      { ...resto, origen, inboxId },
      { memberId: miembro.id, sistema: false, modoDatos: "sobrescribir", soloAvanzar: false },
    );
    await supabase
      .from("inbox_items")
      .update({ estatus: "procesado", interest_id: r.interestId, processed_at: new Date().toISOString(), resultado: r })
      .eq("id", inboxId);
    const { intentarResumen } = await import("@/lib/resumen");
    await intentarResumen(supabase, r.interestId);
    revalidatePath("/", "layout");
    return { ok: true, interestId: r.interestId };
  } catch (e) {
    if (e instanceof ErrorAplicar) return { error: e.message };
    throw e;
  }
}

export async function descartarCaptura(inboxId: string) {
  const { supabase } = await requiereEditor();
  await supabase.from("inbox_items").update({ estatus: "descartado", processed_at: new Date().toISOString() }).eq("id", inboxId);
  revalidatePath("/captura");
}

/** Vuelve a procesar un correo reenviado que falló, con su texto y anexos guardados. */
export async function reintentarCorreo(inboxId: string): Promise<{ ok: true; aplicado: boolean; razon?: string } | { error: string }> {
  const { supabase, miembro } = await requiereEditor();
  const { data: item } = await supabase.from("inbox_items").select("texto, archivos, remitente_correo").eq("id", inboxId).single();
  if (!item) return { error: "No se encontró el correo." };
  const { supabaseAdmin } = await import("@/lib/supabase/admin");
  const { procesarCorreoAutomatico } = await import("@/lib/captura");
  try {
    const r = await procesarCorreoAutomatico(supabaseAdmin(), {
      texto: item.texto ?? "",
      archivos: item.archivos ?? [],
      memberId: miembro.id,
      remitente: item.remitente_correo ?? "",
    });
    await supabase.from("inbox_items").delete().eq("id", inboxId);
    revalidatePath("/", "layout");
    return r.aplicado ? { ok: true, aplicado: true } : { ok: true, aplicado: false, razon: r.razon };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
