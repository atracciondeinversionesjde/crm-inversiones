import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson, sesionApi } from "@/lib/api";
import { cargarExpediente, textoExpediente } from "@/lib/expediente";
import { CONTEXTO, estructurado } from "@/lib/ia";

export const maxDuration = 120;

const T = (d: string) => z.string().describe(`${d} Cadena vacía si no aparece.`);
const Esquema = z.object({
  personas: z.array(
    z.object({
      nombre: z.string(),
      organizacion: T("Organización."),
      cargo: T("Puesto o cargo."),
      correo: T("Correo."),
      notas: T("Su papel en este interés, en una frase."),
    }),
  ),
});

/** Detecta con IA las personas clave de un interés a partir de su expediente. */
export async function POST(req: Request) {
  const s = await sesionApi();
  if ("error" in s) return s.error;
  try {
    const { interestId } = (await req.json()) as { interestId: string };
    const exp = await cargarExpediente(s.supabase, interestId);
    if (!exp) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const textos = exp.notices
      .filter((n) => n.texto)
      .map((n) => `${n.numero}:\n${(n.texto ?? "").slice(0, 3000)}`)
      .join("\n\n")
      .slice(0, 60000);
    const r = await estructurado({
      esquema: Esquema,
      sistema: `${CONTEXTO}\n\nTu tarea: identificar a las personas relevantes de un interés de inversión (directivos de la empresa, funcionarios de la RME, de dependencias, SEDECOs y cámaras) con su organización y cargo. No incluyas al equipo de la JDE ni buzones genéricos. No inventes.`,
      contenido: [{ type: "text", text: `${textoExpediente(exp)}${textos ? `\n\nTEXTO COMPLETO DE LOS NOTICES:\n${textos}` : ""}` }],
      effort: "low",
    });
    const { data: prev } = await s.supabase.from("personas").select("nombre").eq("interest_id", interestId);
    const ya = new Set((prev ?? []).map((p) => p.nombre.trim().toLowerCase()));
    const v = (x: string) => (x.trim() ? x.trim() : null);
    const nuevas = [...new Map(r.personas.filter((p) => p.nombre.trim() && !ya.has(p.nombre.trim().toLowerCase())).map((p) => [p.nombre.trim().toLowerCase(), p])).values()];
    if (nuevas.length)
      await s.supabase.from("personas").insert(
        nuevas.map((p) => ({ interest_id: interestId, nombre: p.nombre.trim(), organizacion: v(p.organizacion), cargo: v(p.cargo), correo: v(p.correo), notas: v(p.notas) })),
      );
    return NextResponse.json({ agregadas: nuevas.length });
  } catch (e) {
    return errorJson(e);
  }
}
