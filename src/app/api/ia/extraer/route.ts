import { NextResponse } from "next/server";
import { errorJson, sesionApi } from "@/lib/api";
import { procesarCaptura, type ArchivoCaptura } from "@/lib/captura";

export const maxDuration = 300;

export async function POST(req: Request) {
  const s = await sesionApi();
  if ("error" in s) return s.error;
  try {
    const { texto, archivos = [], interestId } = (await req.json()) as { texto?: string; archivos?: ArchivoCaptura[]; interestId?: string | null };
    if (!texto?.trim() && !archivos.length) return NextResponse.json({ error: "Pega un texto o adjunta un archivo." }, { status: 400 });
    if (archivos.some((a) => !a.path.startsWith("capturas/"))) return NextResponse.json({ error: "Ruta de archivo no válida." }, { status: 400 });
    const origen = archivos.some((a) => a.tipo === "application/pdf") ? "pdf" : archivos.length ? "imagen" : "texto";
    const r = await procesarCaptura(s.supabase, { texto, archivos, interestId, origen, createdBy: s.miembro.id });
    return NextResponse.json(r);
  } catch (e) {
    return errorJson(e);
  }
}
