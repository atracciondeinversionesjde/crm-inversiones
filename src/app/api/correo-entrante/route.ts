import { after, NextResponse } from "next/server";
import PostalMime from "postal-mime";
import { procesarCorreoAutomatico, type ArchivoCaptura } from "@/lib/captura";
import { alimentarDirectorio } from "@/lib/directorio";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Recepción de correos reenviados al CRM.
 * Lo llama el script de Gmail (scripts/gmail-a-crm.gs) o un servicio de correo entrante con
 * el formato JSON de Postmark: https://DOMINIO/api/correo-entrante?token=CORREO_ENTRANTE_TOKEN
 *
 * - Solo se procesan correos cuyo remitente esté en la lista de correos autorizados.
 * - Se guardan TODOS los anexos (y el correo original) y se ligan al notice correspondiente.
 * - Los correos adjuntos (.eml, "reenviar como datos adjuntos") se abren: su texto y sus anexos se incluyen.
 * - Si no hay dudas, la información se aplica directamente; si las hay, queda en la bandeja de "Capturar".
 */
export const maxDuration = 300;

type Adjunto = { Name: string; Content: string; ContentType: string; ContentLength?: number };
type Inbound = {
  FromFull?: { Email?: string };
  From?: string;
  Subject?: string;
  TextBody?: string;
  HtmlBody?: string;
  Date?: string;
  Attachments?: Adjunto[];
};

const MAX_ANEXO = 25 * 1024 * 1024;
const esEml = (a: { ContentType: string; Name: string }) => a.ContentType === "message/rfc822" || /\.eml$/i.test(a.Name);
const limpiarNombre = (n: string) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\-]+/g, "_").slice(-120) || "archivo";
const deHtml = (h: string) => h.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/[ \t]+/g, " ");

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
    return NextResponse.json({ ok: true, ignorado: true }); // 200 para que no se reintente
  }

  after(async () => {
    const lote = `correo/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}`;
    const archivos: ArchivoCaptura[] = [];
    const textos: string[] = [];
    let n = 0;

    const guardar = async (nombre: string, tipo: string, datos: Uint8Array, paraIA = true) => {
      if (datos.byteLength > MAX_ANEXO) return;
      const path = `${lote}/${String(++n).padStart(2, "0")}_${limpiarNombre(nombre)}`;
      const { error } = await sb.storage.from("adjuntos").upload(path, datos, { contentType: tipo || "application/octet-stream" });
      if (!error) archivos.push({ path, nombre, tipo: tipo || "application/octet-stream", tamano: datos.byteLength, paraIA });
    };

    for (const a of correo.Attachments ?? []) {
      const datos = new Uint8Array(Buffer.from(a.Content, "base64"));
      const esOriginal = /^correo-original\.eml$/i.test(a.Name);
      await guardar(a.Name, a.ContentType, datos, !esEml(a)); // el .eml se guarda tal cual, como respaldo
      if (esEml(a) && !esOriginal) {
        // Correo reenviado como adjunto: se abre para leer su texto y sus anexos
        try {
          const e = await PostalMime.parse(datos);
          textos.push(
            [
              `--- Correo adjunto «${a.Name}» ---`,
              `De: ${e.from?.address ?? ""} ${e.from?.name ?? ""}`,
              `Fecha: ${e.date ?? ""}`,
              `Asunto: ${e.subject ?? ""}`,
              e.text || deHtml(e.html ?? ""),
            ].join("\n"),
          );
          for (const x of e.attachments) {
            const contenido = typeof x.content === "string" ? new Uint8Array(Buffer.from(x.content, x.encoding === "base64" ? "base64" : "utf8")) : new Uint8Array(x.content);
            if (x.related) continue; // imágenes incrustadas en la firma
            await guardar(x.filename ?? "anexo", x.mimeType, contenido);
          }
        } catch (err) {
          console.warn("No se pudo abrir el correo adjunto", a.Name, err);
        }
      }
    }

    const texto = [
      `Asunto del reenvío: ${correo.Subject ?? ""}`,
      `Reenviado al CRM por: ${remitente}`,
      "",
      correo.TextBody || deHtml(correo.HtmlBody ?? ""),
      ...textos,
    ]
      .join("\n")
      .slice(0, 180000);

    // Los encabezados del correo (De, Para, CC) alimentan el directorio de contactos
    await alimentarDirectorio(sb, texto).catch(() => 0);
    try {
      const r = await procesarCorreoAutomatico(sb, { texto, archivos, memberId: permitido.member_id, remitente });
      console.log(r.aplicado ? `Correo aplicado a ${r.resumen.nombre}` : `Correo a revisión: ${r.razon}`);
    } catch (e) {
      await sb.from("inbox_items").insert({
        origen: "correo",
        texto,
        archivos,
        estatus: "error",
        automatico: true,
        error: e instanceof Error ? e.message : String(e),
        remitente_correo: remitente,
        created_by: permitido.member_id,
      });
    }
  });

  return NextResponse.json({ ok: true });
}
