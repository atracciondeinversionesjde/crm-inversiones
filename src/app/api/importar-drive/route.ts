import { NextResponse } from "next/server";
import { alimentarDirectorio, textoDePdf } from "@/lib/directorio";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Importación de archivos de Google Drive al almacenamiento del CRM.
 * La usa el script scripts/drive-a-crm.gs, que corre en la cuenta de Google dueña de los archivos.
 *   GET  ?token=…            → archivos y carpetas pendientes
 *   POST ?token=…            → { drive_id, nombre, mime, contenido (base64), interest_id? }  guarda un archivo
 *   POST ?token=…&error=1    → { drive_id, error }  marca un archivo que no se pudo leer
 *   POST ?token=…&carpeta=1  → { interest_id }  marca la carpeta de un interés como revisada
 */
export const maxDuration = 120;

const autorizado = (req: Request) => {
  const t = new URL(req.url).searchParams.get("token");
  return !!process.env.CORREO_ENTRANTE_TOKEN && t === process.env.CORREO_ENTRANTE_TOKEN;
};
const limpiar = (n: string) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\-]+/g, "_").slice(-120) || "archivo";
const folderId = (u: string | null) => (u ?? "").match(/\/folders\/([\w-]{20,})/)?.[1] ?? null;

export async function GET(req: Request) {
  if (!autorizado(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const limite = Math.min(Number(new URL(req.url).searchParams.get("limite") ?? 25), 100);
  const sb = supabaseAdmin();
  const { data: docs } = await sb.from("documentos").select("drive_id, nombre").not("drive_id", "is", null).is("path", null).is("drive_error", null).limit(2000);
  const unicos = [...new Map((docs ?? []).map((d) => [d.drive_id, d])).values()];
  const { data: ints } = await sb.from("interests").select("id, carpeta_url").not("carpeta_url", "is", null).is("carpeta_revisada_at", null).limit(200);
  const carpetas = (ints ?? []).map((i) => ({ interest_id: i.id, folder_id: folderId(i.carpeta_url) })).filter((c) => c.folder_id);
  return NextResponse.json({
    archivos: unicos.slice(0, limite),
    carpetas: carpetas.slice(0, 5),
    pendientes: { archivos: unicos.length, carpetas: carpetas.length },
  });
}

export async function POST(req: Request) {
  if (!autorizado(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const url = new URL(req.url);
  const sb = supabaseAdmin();
  const body = (await req.json()) as { drive_id?: string; nombre?: string; mime?: string; contenido?: string; interest_id?: string; error?: string };

  if (url.searchParams.get("carpeta")) {
    await sb.from("interests").update({ carpeta_revisada_at: new Date().toISOString() }).eq("id", body.interest_id!);
    return NextResponse.json({ ok: true });
  }
  if (!body.drive_id) return NextResponse.json({ error: "Falta drive_id" }, { status: 400 });
  if (url.searchParams.get("error")) {
    await sb.from("documentos").update({ drive_error: (body.error ?? "Error").slice(0, 300) }).eq("drive_id", body.drive_id);
    return NextResponse.json({ ok: true });
  }

  const datos = new Uint8Array(Buffer.from(body.contenido ?? "", "base64"));
  const nombre = body.nombre || "archivo";
  const mime = body.mime || "application/octet-stream";
  const path = `drive/${body.drive_id}/${limpiar(nombre)}`;
  const { error } = await sb.storage.from("adjuntos").upload(path, datos, { contentType: mime, upsert: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const { data: existentes } = await sb.from("documentos").select("id, categoria, notice_id, nombre").eq("drive_id", body.drive_id);
  if (existentes?.length) {
    for (const d of existentes)
      await sb
        .from("documentos")
        .update({ path, tipo: mime, tamano: datos.byteLength, nombre: d.categoria === "notice" ? d.nombre : nombre, drive_error: null })
        .eq("id", d.id);
  } else if (body.interest_id) {
    // Archivo encontrado en la carpeta del interés
    const cat = /ficha/i.test(nombre) ? "ficha" : /carta/i.test(nombre) ? "carta" : "otro";
    await sb.from("documentos").insert({ interest_id: body.interest_id, categoria: cat, nombre, path, drive_id: body.drive_id, tipo: mime, tamano: datos.byteLength });
  }

  // Texto del PDF: lo guarda en el notice (para el buscador) y alimenta el directorio de contactos
  let contactos = 0;
  if (mime === "application/pdf") {
    const texto = await textoDePdf(datos);
    if (texto) {
      const noticeIds = (existentes ?? []).map((d) => d.notice_id).filter(Boolean) as string[];
      if (noticeIds.length) await sb.from("notices").update({ texto }).in("id", noticeIds).is("texto", null);
      contactos = await alimentarDirectorio(sb, texto);
    }
  }
  return NextResponse.json({ ok: true, path, contactos });
}
