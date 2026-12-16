import { NextResponse } from "next/server";
import { errorJson, sesionApi } from "@/lib/api";
import { cargarGestiones, cargarIntereses, cargarPesos, cargarTareas } from "@/lib/datos";
import { hoyISO, mdd } from "@/lib/formato";
import { EsquemaBriefing, estructurado, SISTEMA_BRIEFING } from "@/lib/ia";
import { accionesSugeridas, SECCIONES_ACCION } from "@/lib/reglas";
import { ETAPA_NOMBRE } from "@/lib/tipos";

export const maxDuration = 300;

export async function POST() {
  const s = await sesionApi(false);
  if ("error" in s) return s.error;
  try {
    const [intereses, gestiones, tareas, pesos] = await Promise.all([cargarIntereses(s.supabase), cargarGestiones(s.supabase), cargarTareas(s.supabase), cargarPesos(s.supabase)]);
    const acciones = accionesSugeridas(intereses, gestiones, tareas, pesos).slice(0, 45);
    const nombreSeccion = Object.fromEntries(SECCIONES_ACCION.map((x) => [x.tipo, x.nombre]));
    const activos = intereses.filter((i) => i.estatus === "activo");
    const texto = [
      `Fecha: ${hoyISO()}`,
      `Portafolio: ${activos.length} intereses activos; ${mdd(activos.filter((i) => i.etapa !== "aterrizado").reduce((a, i) => a + (i.monto_usd ?? 0), 0))} en seguimiento.`,
      "",
      "Acciones sugeridas por las reglas (ordenadas por puntaje):",
      ...acciones.map(
        (a) =>
          `- [${nombreSeccion[a.tipo]}] ${a.interes.nombre} (${a.interes.ref_inicial}; ${a.interes.rme_nombre ?? "—"}; ${ETAPA_NOMBRE[a.interes.etapa]}; ${mdd(a.interes.monto_usd, "monto s/e")}; prioridad ${a.interes.prioridad_manual ?? "—"}; puntaje ${Math.round(a.puntaje)}): ${a.titulo}. ${a.detalle}`,
      ),
    ].join("\n");
    const b = await estructurado({ esquema: EsquemaBriefing, sistema: SISTEMA_BRIEFING, contenido: [{ type: "text", text: texto }], effort: "medium" });
    return NextResponse.json(b);
  } catch (e) {
    return errorJson(e);
  }
}
