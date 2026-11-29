import { NextResponse } from "next/server";
import { errorJson, sesionApi } from "@/lib/api";
import { copiasSugeridas, cargarExpediente, lineaRef, textoExpediente } from "@/lib/expediente";
import { fechaLarga, hoyISO } from "@/lib/formato";
import { EsquemaBorrador, estructurado, sistemaBorrador, tipoEcoNombre } from "@/lib/ia";
import { TIPOS_ECO } from "@/lib/tipos";

export const maxDuration = 300;

export async function POST(req: Request) {
  const s = await sesionApi();
  if ("error" in s) return s.error;
  try {
    const { interestId, tipo, destinatario, instrucciones } = (await req.json()) as {
      interestId: string;
      tipo: string;
      destinatario?: string;
      instrucciones?: string;
    };
    const exp = await cargarExpediente(s.supabase, interestId);
    if (!exp) return NextResponse.json({ error: "Interés no encontrado" }, { status: 404 });
    const def = TIPOS_ECO.find((t) => t.id === tipo) ?? TIPOS_ECO[TIPOS_ECO.length - 1];

    // Ejemplos reales del tipo (y, si hay pocos, de tipos afines)
    const { data: ejemplosTipo } = await s.supabase.from("eco_examples").select("numero, asunto, texto, tipo").eq("tipo", def.id).limit(3);
    let ejemplos = ejemplosTipo ?? [];
    if (ejemplos.length < 2) {
      const { data: otros } = await s.supabase.from("eco_examples").select("numero, asunto, texto, tipo").neq("tipo", def.id).limit(3 - ejemplos.length);
      ejemplos = [...ejemplos, ...(otros ?? [])];
    }
    const { data: recursos } = await s.supabase.from("resources").select("nombre, descripcion, contacto, url");

    // Destinatario y copias
    let para = "";
    let cc: string[] = [];
    if (def.destino === "rme") {
      para = exp.rme ? (exp.rme.correo ? `${exp.rme.nombre} <${exp.rme.correo}>` : exp.rme.nombre) : "[RME]";
      cc = await copiasSugeridas(s.supabase, exp);
    } else if (def.destino === "interno") {
      para = destinatario || "Secretaría Particular <sparticular@sre.gob.mx>; Agenda Canciller <agendacanciller@sre.gob.mx>";
    } else {
      const nombre = destinatario?.trim() || "[dependencia o actor]";
      const { data: actor } = await s.supabase.from("actors").select("nombre, correo").eq("nombre", nombre).maybeSingle();
      para = actor?.correo ? `${actor.nombre} <${actor.correo}>` : nombre;
      cc = await copiasSugeridas(s.supabase, exp);
      if (exp.rme) cc.push(exp.rme.correo ? `${exp.rme.nombre} <${exp.rme.correo}>` : exp.rme.nombre);
    }

    const hoy = hoyISO();
    const ref = lineaRef(exp.notices);
    const pedido = [
      `Tipo de notice: ${tipoEcoNombre(def.id)} — ${def.descripcion}`,
      `Destinatario: ${def.destino === "rme" ? exp.rme?.nombre ?? "la RME" : para}`,
      `Fecha del notice: Ciudad de México, a ${fechaLarga(hoy)}`,
      `Usa exactamente esta línea de referencia: ${ref}`,
      instrucciones?.trim() ? `Instrucciones de la persona que redacta: ${instrucciones.trim()}` : "",
      recursos?.length
        ? `Recursos que se pueden ofrecer si vienen al caso:\n${recursos.map((r) => `- ${r.nombre}: ${r.descripcion ?? ""} ${r.contacto ?? ""} ${r.url ?? ""}`).join("\n")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const b = await estructurado({
      esquema: EsquemaBorrador,
      sistema: sistemaBorrador(ejemplos),
      contenido: [{ type: "text", text: `${textoExpediente(exp)}\n\n---\n${pedido}` }],
      effort: "medium",
    });

    const iniciales = ["FHG", "ADS", s.miembro.iniciales].filter((v, k, a) => a.indexOf(v) === k).join("/");
    const anio = hoy.slice(0, 4);
    return NextResponse.json({
      tipo: def.id,
      para,
      cc: [...new Set(cc)].join("; "),
      asunto: `ECO/____/${anio}.- ${b.asunto}`,
      cuerpo: `${b.cuerpo.trim()}\n\n${iniciales}`,
      para_revisar: b.para_revisar,
    });
  } catch (e) {
    return errorJson(e);
  }
}
