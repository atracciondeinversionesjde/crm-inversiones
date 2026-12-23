import { NextResponse } from "next/server";
import { errorJson, sesionApi } from "@/lib/api";
import { normalizarPregunta } from "@/lib/consultas";
import { cargarIntereses } from "@/lib/datos";
import { cargarExpediente, textoExpediente } from "@/lib/expediente";
import { hoyISO, mdd } from "@/lib/formato";
import { EsquemaRespuesta, EsquemaSeleccion, estructurado, sistemaPregunta } from "@/lib/ia";
import { ETAPA_CORTO, PIPE_NOMBRE } from "@/lib/tipos";

export const maxDuration = 300;

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export async function POST(req: Request) {
  const s = await sesionApi(false);
  if ("error" in s) return s.error;
  try {
    const { pregunta } = (await req.json()) as { pregunta: string };
    if (!pregunta?.trim()) return NextResponse.json({ error: "Escribe una pregunta." }, { status: 400 });
    const intereses = await cargarIntereses(s.supabase);

    // Tabla compacta de todo el portafolio
    const tabla = intereses
      .map((i) =>
        [
          i.ref_inicial,
          i.nombre,
          i.rme_nombre ?? "—",
          i.pais ?? "—",
          i.sector ?? "—",
          ETAPA_CORTO[i.etapa],
          i.estatus,
          i.origen_registro === "aterrizaje" ? "aterrizada no reportada como interés" : "reportado como interés",
          `monto ${mdd(i.monto_usd, "s/e")}`,
          i.monto_aterrizado_usd ? `aterrizado ${mdd(i.monto_aterrizado_usd)}` : "",
          `PDE ${PIPE_NOMBRE[i.pipe_registro] ?? i.pipe_registro}`,
          `${i.dias_sin_novedad ?? "?"} días sin novedad`,
          (i.resumen_ejecutivo ?? i.descripcion_corta ?? "").replace(/\s+/g, " ").slice(0, 220),
        ]
          .filter(Boolean)
          .join(" | "),
      )
      .join("\n");

    // 1) ¿Qué intereses hay que revisar a detalle? (coincidencias de texto + selección de la IA)
    const q = sinAcentos(pregunta);
    const porTexto = intereses
      .filter((i) => {
        const palabras = sinAcentos(`${i.nombre} ${i.ref_inicial}`).split(/[^a-z0-9]+/).filter((w) => w.length > 3);
        return palabras.some((w) => q.includes(w)) || q.includes(sinAcentos(i.ref_inicial));
      })
      .map((i) => i.ref_inicial);
    const sel = await estructurado({
      esquema: EsquemaSeleccion,
      sistema: sistemaPregunta(hoyISO()),
      contenido: [{ type: "text", text: `Portafolio:\n${tabla}\n\nPregunta: ${pregunta}\n\nIndica qué intereses hay que revisar a detalle.` }],
      effort: "low",
    });
    const refs = [...new Set([...porTexto, ...sel.refs])].slice(0, 6);
    const detalle: string[] = [];
    for (const ref of refs) {
      const i = intereses.find((x) => x.ref_inicial === ref);
      if (!i) continue;
      const exp = await cargarExpediente(s.supabase, i.id);
      if (exp) detalle.push(textoExpediente(exp));
    }

    // 2) Respuesta
    const r = await estructurado({
      esquema: EsquemaRespuesta,
      sistema: sistemaPregunta(hoyISO()),
      contenido: [
        {
          type: "text",
          text: `Portafolio completo (una línea por registro):\n${tabla}\n\n${detalle.length ? `Expedientes a detalle:\n\n${detalle.join("\n\n---\n\n")}` : ""}\n\nPregunta: ${pregunta}`,
        },
      ],
      effort: "medium",
    });
    const enlaces = r.intereses
      .map((ref) => intereses.find((i) => i.ref_inicial === ref))
      .filter(Boolean)
      .map((i) => ({ id: i!.id, nombre: i!.nombre, ref: i!.ref_inicial }));
    // 3) Guardar en el historial del equipo
    const { data: guardada, error: errGuardar } = await s.supabase
      .from("consultas")
      .insert({ pregunta: pregunta.trim(), pregunta_norm: normalizarPregunta(pregunta), respuesta: r.respuesta, intereses: enlaces, autor_id: s.miembro.id })
      .select("*")
      .single();
    if (errGuardar) console.error("No se guardó la consulta:", errGuardar.message);
    return NextResponse.json({ respuesta: r.respuesta, intereses: enlaces, consulta: guardada ?? null });
  } catch (e) {
    return errorJson(e);
  }
}
