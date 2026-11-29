/**
 * Reglas de negocio del CRM: puntaje de prioridad, turno, salud y acciones sugeridas.
 * Todo es determinista y explicable: cada punto y cada acción trae su razón.
 */
import { diasEntre, hoyISO, mdd } from "./formato";
import type { Etapa, Gestion, InterestSummary, Tarea } from "./tipos";
import { ETAPA_ORDEN } from "./tipos";

// ---------------------------------------------------------------- Umbrales
export const UMBRALES = {
  responderDias: 3, // la RME escribió y no hemos respondido en N días
  responderMax: 60, // más allá de esto ya no es "responder" sino "tocar base"
  tocarBaseDias: 45, // sin novedades en N días → preguntar novedades
  dormidoDias: 120, // sin novedades en N días → proponer Dormido
  descartarDias: 240, // sin novedades en N días → proponer Descartar
  gestionSinRespuestaDias: 21, // gestión enviada sin respuesta → reiterar
  fechaProximaDias: 21, // visita/reunión próxima
};

export type Turno = "jde" | "contraparte" | "nadie";

export function turno(i: InterestSummary): Turno {
  if (i.estatus !== "activo" || i.etapa === "concretado") return "nadie";
  if (!i.ultimo_notice_direccion) return "jde";
  if (i.ultimo_notice_direccion === "entrante") return "jde";
  return "contraparte";
}

export const TURNO_NOMBRE: Record<Turno, string> = {
  jde: "Le toca a la JDE",
  contraparte: "Esperando a la RME / dependencia",
  nadie: "—",
};

export type Salud = "activo" | "enfriandose" | "frio" | "cerrado";
export function salud(i: InterestSummary): Salud {
  if (i.estatus !== "activo" || i.etapa === "concretado") return "cerrado";
  const d = i.dias_sin_novedad ?? 0;
  if (d > UMBRALES.dormidoDias) return "frio";
  if (d > UMBRALES.tocarBaseDias) return "enfriandose";
  return "activo";
}
export const SALUD_NOMBRE: Record<Salud, string> = {
  activo: "Con movimiento",
  enfriandose: "Enfriándose",
  frio: "Frío",
  cerrado: "—",
};

// ---------------------------------------------------------------- Puntaje
export type Puntaje = { total: number; razones: { pts: number; texto: string }[] };

const PTS_ETAPA: Record<Etapa, number> = {
  recibido: 6,
  deteccion: 4,
  diagnostico: 8,
  vinculacion: 10,
  facilitacion: 14,
  decision: 10,
  concretado: 0,
  postinversion: 2,
};

export function puntaje(i: InterestSummary, hoy = hoyISO()): Puntaje {
  const r: { pts: number; texto: string }[] = [];
  const add = (pts: number, texto: string) => pts !== 0 && r.push({ pts, texto });

  const m = i.monto_usd ?? 0;
  if (m >= 1e9) add(30, `Monto ${mdd(m)}`);
  else if (m >= 3e8) add(25, `Monto ${mdd(m)}`);
  else if (m >= 1e8) add(20, `Monto ${mdd(m)}`);
  else if (m >= 2.5e7) add(14, `Monto ${mdd(m)}`);
  else if (m >= 5e6) add(8, `Monto ${mdd(m)}`);
  else if (m > 0) add(4, `Monto ${mdd(m)}`);
  else add(3, "Monto sin estimar");

  if (i.prioridad_manual === "maxima") add(25, "Prioridad marcada como Máxima");
  else if (i.prioridad_manual === "alta") add(15, "Prioridad marcada como Alta");
  else if (i.prioridad_manual === "media") add(7, "Prioridad marcada como Media");

  add(PTS_ETAPA[i.etapa], `Etapa avanzada (${i.etapa})`);
  if (i.plan_mexico) add(5, "Alineado al Plan México");

  if (turno(i) === "jde") add(10, "La última comunicación espera respuesta de la JDE");

  if (i.proxima_fecha) {
    const d = diasEntre(hoy, i.proxima_fecha);
    if (d >= 0 && d <= UMBRALES.fechaProximaDias) add(15, `Fecha próxima en ${d} días: ${i.proxima_fecha_motivo ?? ""}`.trim());
  }
  if (i.tareas_vencidas > 0) add(5, `${i.tareas_vencidas} tarea(s) vencida(s)`);

  const dias = i.dias_sin_novedad ?? 0;
  if (dias <= 30) add(5, "Con movimiento reciente");
  else if (dias > UMBRALES.dormidoDias) add(-8, `${dias} días sin novedades`);

  if (i.estatus !== "activo") return { total: 0, razones: [{ pts: 0, texto: `Interés ${i.estatus}` }] };
  if (i.etapa === "concretado") return { total: Math.round(r.reduce((s, x) => s + x.pts, 0) / 3), razones: r };
  return { total: r.reduce((s, x) => s + x.pts, 0), razones: r };
}

// ---------------------------------------------------------------- Sugerencia de etapa (reglas)
export function sugerenciaEtapa(
  i: InterestSummary,
  gestiones: Gestion[],
  hayReunion: boolean,
): { etapa: Etapa; razon: string } | null {
  if (i.estatus !== "activo") return null;
  const orden = ETAPA_ORDEN[i.etapa];
  if (i.etapa === "recibido" && i.notices_salientes > 0)
    return { etapa: "deteccion", razon: "Ya existe al menos un notice de respuesta de la JDE." };
  if (orden < ETAPA_ORDEN.vinculacion && gestiones.some((g) => g.estatus !== "cancelada"))
    return { etapa: "vinculacion", razon: "Hay gestiones enviadas a otros actores (DGCP, AMSDE, dependencias o cámaras)." };
  if (orden < ETAPA_ORDEN.facilitacion && hayReunion)
    return { etapa: "facilitacion", razon: "El historial registra reuniones o videollamadas con la empresa." };
  if (orden < ETAPA_ORDEN.diagnostico && (i.necesidades ?? "").trim().length > 20)
    return { etapa: "diagnostico", razon: "La empresa ya planteó necesidades o requerimientos concretos." };
  return null;
}

// ---------------------------------------------------------------- Acciones ("Mi semana")
export type TipoAccion =
  | "fecha_proxima"
  | "responder"
  | "gestion_sin_respuesta"
  | "tarea"
  | "tocar_base"
  | "proponer_dormido"
  | "proponer_descartar"
  | "registro_pipe"
  | "recibido_sin_acuse";

export type Accion = {
  clave: string;
  tipo: TipoAccion;
  interes: InterestSummary;
  titulo: string;
  detalle: string;
  puntaje: number;
  borrador?: string; // tipo de ECO sugerido
  tareaId?: string;
  gestionId?: string;
};

export const SECCIONES_ACCION: { tipo: TipoAccion; nombre: string; ayuda: string }[] = [
  { tipo: "fecha_proxima", nombre: "Fechas próximas", ayuda: "Visitas, reuniones o plazos en las próximas tres semanas." },
  { tipo: "recibido_sin_acuse", nombre: "Intereses nuevos sin acuse", ayuda: "Llegaron y la JDE todavía no ha respondido." },
  { tipo: "responder", nombre: "Toca responder", ayuda: "La RME o una dependencia escribió y la última palabra no es de la JDE." },
  { tipo: "gestion_sin_respuesta", nombre: "Gestiones sin respuesta", ayuda: `Solicitudes a otros actores con más de ${UMBRALES.gestionSinRespuestaDias} días sin respuesta: conviene reiterar.` },
  { tipo: "tarea", nombre: "Tareas pendientes", ayuda: "Tareas asignadas, primero las vencidas." },
  { tipo: "tocar_base", nombre: "Tocar base con la RME", ayuda: `Sin novedades en más de ${UMBRALES.tocarBaseDias} días: preguntar al agregado o a la RME.` },
  { tipo: "registro_pipe", nombre: "Pedir registro en el PIPE", ayuda: "Intereses con avance que la RME no ha registrado." },
  { tipo: "proponer_dormido", nombre: "Proponer pasar a Dormido", ayuda: `Más de ${UMBRALES.dormidoDias} días sin novedades. Consultar vigencia o marcar como Dormido.` },
  { tipo: "proponer_descartar", nombre: "Proponer descartar", ayuda: `Más de ${UMBRALES.descartarDias} días sin novedades.` },
];

export function accionesSugeridas(
  intereses: InterestSummary[],
  gestiones: Gestion[],
  tareas: Tarea[],
  hoy = hoyISO(),
): Accion[] {
  const out: Accion[] = [];
  const porId = new Map(intereses.map((i) => [i.id, i]));

  for (const i of intereses) {
    if (i.estatus !== "activo") continue;
    const p = puntaje(i, hoy).total;
    const dias = i.dias_sin_novedad ?? 0;
    const cerrado = i.etapa === "concretado" || i.etapa === "postinversion";

    if (i.proxima_fecha) {
      const d = diasEntre(hoy, i.proxima_fecha);
      if (d >= 0 && d <= UMBRALES.fechaProximaDias)
        out.push({
          clave: `fecha-${i.id}`,
          tipo: "fecha_proxima",
          interes: i,
          titulo: d === 0 ? "Hoy" : `En ${d} días`,
          detalle: i.proxima_fecha_motivo ?? "Fecha relevante registrada",
          puntaje: p + 50 - d,
        });
    }

    if (cerrado) {
      if (i.etapa === "concretado" && turno(i) === "jde" && dias >= UMBRALES.responderDias && dias <= UMBRALES.responderMax)
        out.push({
          clave: `resp-${i.id}`, tipo: "responder", interes: i, puntaje: p,
          titulo: `Agradecer a ${i.rme_nombre ?? "la RME"}`,
          detalle: `Último: ${i.ultimo_notice_numero} hace ${dias} días.`,
          borrador: "agradecimiento",
        });
      continue;
    }

    if (i.etapa === "recibido" && dias <= UMBRALES.responderMax) {
      out.push({
        clave: `acuse-${i.id}`, tipo: "recibido_sin_acuse", interes: i, puntaje: p + 20,
        titulo: `Acusar recibo a ${i.rme_nombre ?? "la RME"}`,
        detalle: `Llegó ${i.ref_inicial} hace ${dias} días y no hay respuesta de la JDE.`,
        borrador: "agradecimiento",
      });
      continue;
    }

    if (dias > UMBRALES.descartarDias) {
      out.push({
        clave: `desc-${i.id}`, tipo: "proponer_descartar", interes: i, puntaje: p,
        titulo: `${dias} días sin novedades`,
        detalle: "Si ya se consultó su vigencia sin respuesta, conviene descartarlo con motivo.",
        borrador: "seguimiento_activo",
      });
      continue;
    }
    if (dias > UMBRALES.dormidoDias) {
      out.push({
        clave: `dorm-${i.id}`, tipo: "proponer_dormido", interes: i, puntaje: p,
        titulo: `${dias} días sin novedades`,
        detalle: "Consultar a la RME si sigue vigente; si no hay respuesta, pasarlo a Dormido.",
        borrador: "seguimiento_activo",
      });
      continue;
    }

    if (turno(i) === "jde" && dias >= UMBRALES.responderDias && dias <= UMBRALES.responderMax) {
      out.push({
        clave: `resp-${i.id}`, tipo: "responder", interes: i, puntaje: p + 10,
        titulo: `Responder ${i.ultimo_notice_numero ?? ""}`.trim(),
        detalle: `${i.ultimo_notice_remitente ?? "La contraparte"} escribió hace ${dias} días: ${(i.ultimo_notice_resumen ?? "").slice(0, 160)}${(i.ultimo_notice_resumen ?? "").length > 160 ? "…" : ""}`,
        borrador: "agradecimiento",
      });
    } else if (dias > UMBRALES.tocarBaseDias) {
      out.push({
        clave: `base-${i.id}`, tipo: "tocar_base", interes: i, puntaje: p,
        titulo: `Pedir novedades a ${i.rme_nombre ?? "la RME"}`,
        detalle: `${dias} días sin novedades. Último: ${i.ultimo_notice_numero ?? "—"}.`,
        borrador: "seguimiento_activo",
      });
    }

    if (i.pipe_registro === "no_registrado" && ETAPA_ORDEN[i.etapa] >= ETAPA_ORDEN.diagnostico && i.rme_nombre)
      out.push({
        clave: `pipe-${i.id}`, tipo: "registro_pipe", interes: i, puntaje: p - 10,
        titulo: `Solicitar a ${i.rme_nombre} el registro en el PIPE`,
        detalle: "El interés ya tiene avance y no está registrado.",
        borrador: "agradecimiento",
      });
  }

  for (const g of gestiones) {
    if (g.estatus !== "enviada" || !g.fecha_envio) continue;
    const i = porId.get(g.interest_id);
    if (!i || i.estatus !== "activo") continue;
    const d = diasEntre(g.fecha_envio, hoy);
    if (d < UMBRALES.gestionSinRespuestaDias) continue;
    out.push({
      clave: `ges-${g.id}`, tipo: "gestion_sin_respuesta", interes: i, gestionId: g.id,
      puntaje: puntaje(i, hoy).total + Math.min(d, 60) / 6,
      titulo: `${g.actor}: ${d} días sin respuesta`,
      detalle: (g.descripcion ?? "").slice(0, 180),
      borrador: ["DGCP", "AMSDE"].includes(g.actor) ? "canalizacion_sedeco" : g.actor === "JUCI" ? "solicitud_juci" : "reunion_dependencia",
    });
  }

  for (const t of tareas) {
    if (t.estatus !== "pendiente") continue;
    const i = t.interest_id ? porId.get(t.interest_id) : undefined;
    if (i && i.estatus !== "activo") continue;
    const vencida = t.fecha_limite ? t.fecha_limite < hoy : false;
    out.push({
      clave: `tarea-${t.id}`, tipo: "tarea", interes: i!, tareaId: t.id,
      puntaje: (i ? puntaje(i, hoy).total : 0) + (vencida ? 30 : 0) + (t.fecha_limite ? 10 : 0),
      titulo: t.titulo,
      detalle: t.fecha_limite ? `${vencida ? "Venció" : "Vence"} el ${t.fecha_limite.split("-").reverse().join("/")}` : "Sin fecha límite",
    });
  }

  return out.filter((a) => a.interes).sort((a, b) => b.puntaje - a.puntaje);
}
