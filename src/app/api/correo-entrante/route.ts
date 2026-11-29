import { after, NextResponse } from "next/server";
import { procesarCaptura, type ArchivoCaptura } from "@/lib/captura";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Recepción de correos reenviados al CRM (formato JSON de "inbound webhook" de Postmark).
 * Configura en Postmark: https://TU-DOMINIO/api/correo-entrante?token=CORREO_ENTRANTE_TOKEN
 * Solo se procesan correos cuyo remitente esté en la lista de correos autorizados.
 */
export const maxDuration = 300;

type Inbound = {
  FromFull?: { Email?: string };
  From?: string;
  Subject?: string;
  TextBody?: string;
  HtmlBody?: string;
  StrippedTextReply?: string;
  Date?: string;
  Attachments?: { Name: string; Content: string; ContentType: string; ContentLength?: number }[];
};

const LEGIBLES = /^(application\/pdf|image\/(png|jpeg|webp|gif)|text\/plain|message\/rfc822)$/;

export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!process.env.CORREO_ENTRANTE_TOKEN || token !== process.env.CORREO_ENTRANTE_TOKEN)
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const correo = (await req.json()) as Inbound;
  const remitente = (correo.FromFull?.Email ?? correo.From ?? "").toLowerCase().replace(/.*<(.+)>.*/, "$1").trim();
  const sb = supabaseAdmin();
  const { data: permitido } = await sb.from("allowed_emails").select("member_id, team_members(activo, rol)").eq("email", remitente).maybeSingle();
  const miembro = permitido?.team_members as unknown as { activo: boolean; rol: string } | null;
  if (!permitido || !miembro?.activo || miembro.rol === "lector") {
    console.warn(`Correo entrante ignorado de ${remitente}`);
    return NextResponse.json({ ok: true, ignorado: true }); // 200 para que el servicio no reintente
  }

  after(async () => {
    const lote = crypto.randomUUID();
    const archivos: ArchivoCaptura[] = [];
    for (const a of correo.Attachments ?? []) {
      if (!LEGIBLES.test(a.ContentType) && !/\.(pdf|png|jpe?g|txt|eml)$/i.test(a.Name)) continue;
      const nombre = a.Name.normalize("NFD").replace(/[^\w.\-]+/g, "_");
      const path = `correo/${lote}/${nombre}`;
      const { error } = await sb.storage.from("adjuntos").upload(path, Buffer.from(a.Content, "base64"), { contentType: a.ContentType });
      if (!error) archivos.push({ path, nombre: a.Name, tipo: a.ContentType });
    }
    const texto = [`Asunto: ${correo.Subject ?? ""}`, `Reenviado por: ${remitente}`, "", correo.TextBody || (correo.HtmlBody ?? "").replace(/<[^>]+>/g, " ")]
      .join("\n")
      .slice(0, 150000);
    try {
      await procesarCaptura(sb, { texto, archivos, origen: "correo", createdBy: permitido.member_id, remitente });
    } catch (e) {
      await sb.from("inbox_items").insert({
        origen: "correo",
        texto,
        archivos,
        estatus: "error",
        error: e instanceof Error ? e.message : String(e),
        remitente_correo: remitente,
        created_by: permitido.member_id,
      });
    }
  });

  return NextResponse.json({ ok: true });
}
