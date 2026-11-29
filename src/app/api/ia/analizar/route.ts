import { NextResponse } from "next/server";
import { errorJson, sesionApi } from "@/lib/api";
import { cargarExpediente, textoExpediente } from "@/lib/expediente";
import { hoyISO } from "@/lib/formato";
import { EsquemaAnalisis, estructurado, sistemaAnalisis } from "@/lib/ia";

export const maxDuration = 300;

export async function POST(req: Request) {
  const s = await sesionApi(false);
  if ("error" in s) return s.error;
  try {
    const { interestId } = (await req.json()) as { interestId: string };
    const exp = await cargarExpediente(s.supabase, interestId);
    if (!exp) return NextResponse.json({ error: "Interés no encontrado" }, { status: 404 });
    const a = await estructurado({
      esquema: EsquemaAnalisis,
      sistema: sistemaAnalisis(hoyISO()),
      contenido: [{ type: "text", text: textoExpediente(exp) }],
      effort: "medium",
    });
    return NextResponse.json(a);
  } catch (e) {
    return errorJson(e);
  }
}
