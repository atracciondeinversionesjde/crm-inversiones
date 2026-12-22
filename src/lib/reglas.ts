/**
 * Reglas de negocio del CRM: puntaje de prioridad, turno, salud y acciones sugeridas.
 * Todo es determinista y explicable: cada punto y cada acción trae su razón.
 */
import { diasEntre, hoyISO, mdd } from "./formato";
import type { Etapa, Gestion, Hito, InterestSummary, Tarea } from "./tipos";
import { ETAPA_ORDEN, HITO_NOMBRE } from "./tipos";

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

export type Turno = "jde" | "contraparte" | "informada" | "sin_accion" | "nadie";

const ES_RME = /^(Consulmex|Embamex|Oficina|Embajada|Consulado)/i;

/** ¿La RME del interés aparece como destinataria o en copia de la última comunicación? */
export function rmeEnCopia(i: InterestSummary): boolean {
  if (!i.rme_nombre) return false;
  const texto = `${i.ultimo_notice_destinatarios ?? ""} ${i.ultimo_notice_cc ?? ""}`.toLowerCase();
  if (!texto.trim()) return false;
  const clave = i.rme_nombre.replace(/^(Consulmex|Embamex|Oficina)\s+/i, "").toLowerCase();
  return texto.includes(i.rme_nombre.toLowerCase()) || (clave.length > 3 && texto.includes(clave));
}

/**
 * ¿A quién le toca mover la siguiente pieza? Solo cuenta lo que la JDE recibe o envía: las
 * comunicaciones entre terceros y las notas internas no cambian el turno (la vista ya las excluye).
 * - "sin_accion": lo último que recibió la JDE solo informa (marcado como "No requiere acción").
 * - "informada": respondió una dependencia o la empresa con la RME en copia; la RME ya está enterada
 *   y la JDE no necesita un notice para notificarle.
 */
export function turno(i: InterestSummary): Turno {
  if (i.estatus !== "activo" || i.etapa === "aterrizado") return "nadie";
  if (!i.ultimo_notice_direccion) return "jde";
  if (i.ultimo_notice_direccion === "saliente") return "contraparte";
  if (i.ultimo_notice_sin_accion) return "sin_accion";
  if (!ES_RME.test(i.ultimo_notice_remitente ?? "") && rmeEnCopia(i)) return "informada";
  return "jde";
}

export const TURNO_NOMBRE: Record<Turno, string> = {
  jde: "Le toca a la JDE",
  contraparte: "Esperando a la RME / dependencia",
  informada: "Respondieron con la RME en copia: no hace falta notificarle",
  sin_accion: "Lo último que recibió la JDE no requiere acción",
  nadie: "—",
};

export type Salud = "activo" | "enfriandose" | "frio" | "cerrado";
export function salud(i: InterestSummary): Salud {
  if (i.estatus !== "activo" || i.etapa === "aterrizado") return "cerrado";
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

// ---------------------------------------------------------------- Puntaje (pesos editables)
export type Pesos = {
  monto_1000: number; // ≥ 1,000 MDD
  monto_300: number; // ≥ 300 MDD
  monto_100: number; // ≥ 100 MDD
  monto_25: number; // ≥ 25 MDD
  monto_5: number; // ≥ 5 MDD
  monto_menor: number; // < 5 MDD
  monto_sin: number; // sin monto estimado
  etapa_identificado: number;
  etapa_evaluacion: number;
  etapa_acompanamiento: number;
  etapa_decision: number;
  plan_mexico: number;
  pde_registrado: number;
  turno_jde: number; // la última comunicación espera respuesta de la JDE
  fecha_proxima: number; // visita o reunión en los próximos días
  tareas_vencidas: number;
  movimiento_reciente: number; // novedades en los últimos 30 días
  frio: number; // más de 120 días sin novedades (normalmente negativo)
};

export const PESOS_PREDETERMINADOS: Pesos = {
  monto_1000: 30, monto_300: 25, monto_100: 20, monto_25: 14, monto_5: 8, monto_menor: 4, monto_sin: 3,
  etapa_identificado: 5, etapa_evaluacion: 8, etapa_acompanamiento: 12, etapa_decision: 10,
  plan_mexico: 5, pde_registrado: 0, turno_jde: 10, fecha_proxima: 15, tareas_vencidas: 5, movimiento_reciente: 5, frio: -8,
};

export const PESOS_DESCRIPCION: { grupo: string; campos: { clave: keyof Pesos; nombre: string }[] }[] = [
  {
    grupo: "Monto estimado (solo cuenta el rango que aplica)",
    campos: [
      { clave: "monto_1000", nombre: "1,000 MDD o más" }, { clave: "monto_300", nombre: "300 a 999 MDD" },
      { clave: "monto_100", nombre: "100 a 299 MDD" }, { clave: "monto_25", nombre: "25 a 99 MDD" },
      { clave: "monto_5", nombre: "5 a 24 MDD" }, { clave: "monto_menor", nombre: "Menos de 5 MDD" }, { clave: "monto_sin", nombre: "Sin monto estimado" },
    ],
  },
  {
    grupo: "Etapa del investor journey",
    campos: [
      { clave: "etapa_identificado", nombre: "Identificado" }, { clave: "etapa_evaluacion", nombre: "En evaluación" },
      { clave: "etapa_acompanamiento", nombre: "En acompañamiento" }, { clave: "etapa_decision", nombre: "Por decidir" },
    ],
  },
  {
    grupo: "Señales",
    campos: [
      { clave: "plan_mexico", nombre: "Alineado al Plan México" },
      { clave: "pde_registrado", nombre: "Registrado en el PDE" },
      { clave: "turno_jde", nombre: "La última comunicación espera respuesta de la JDE" },
      { clave: "fecha_proxima", nombre: `Visita, reunión o plazo en los próximos ${UMBRALES.fechaProximaDias} días` },
      { clave: "tareas_vencidas", nombre: "Tiene tareas vencidas" },
      { clave: "movimiento_reciente", nombre: "Hubo novedades en los últimos 30 días" },
      { clave: "frio", nombre: `Más de ${UMBRALES.dormidoDias} días sin novedades (use un número negativo para restar)` },
    ],
  },
];

export type Puntaje = { total: number; razones: { pts: number; texto: string }[] };

export function puntaje(i: InterestSummary, pesos: Pesos = PESOS_PREDETERMINADOS, hoy = hoyISO()): Puntaje {
  const w = { ...PESOS_PREDETERMINADOS, ...pesos };
  if (i.estatus !== "activo") return { total: 0, razones: [{ pts: 0, texto: `Interés ${i.estatus}` }] };
  if (i.etapa === "aterrizado") return { total: 0, razones: [{ pts: 0, texto: "Inversión aterrizada (fuera del embudo)" }] };
  const r: { pts: number; texto: string }[] = [];
  const add = (pts: number, texto: string) => pts !== 0 && r.push({ pts, texto });

  const m = i.monto_usd ?? 0;
  if (m >= 1e9) add(w.monto_1000, `Monto ${mdd(m)}`);
  else if (m >= 3e8) add(w.monto_300, `Monto ${mdd(m)}`);
  else if (m >= 1e8) add(w.monto_100, `Monto ${mdd(m)}`);
  else if (m >= 2.5e7) add(w.monto_25, `Monto ${mdd(m)}`);
  else if (m >= 5e6) add(w.monto_5, `Monto ${mdd(m)}`);
  else if (m > 0) add(w.monto_menor, `Monto ${mdd(m)}`);
  else add(w.monto_sin, "Monto sin estimar");


  const pe: Record<Exclude<Etapa, "aterrizado">, number> = {
    identificado: w.etapa_identificado, evaluacion: w.etapa_evaluacion, acompanamiento: w.etapa_acompanamiento, decision: w.etapa_decision,
  };
  add(pe[i.etapa as Exclude<Etapa, "aterrizado">] ?? 0, `Etapa: ${i.etapa}`);
  if (i.plan_mexico) add(w.plan_mexico, "Alineado al Plan México");
  if (i.pipe_registro === "aprobado") add(w.pde_registrado, "Registrado en el PDE");
  if (turno(i) === "jde") add(w.turno_jde, "La última comunicación espera respuesta de la JDE");
  if (i.proxima_fecha) {
    const d = diasEntre(hoy, i.proxima_fecha);
    if (d >= 0 && d <= UMBRALES.fechaProximaDias) add(w.fecha_proxima, `Fecha próxima en ${d} días: ${i.proxima_fecha_motivo ?? ""}`.trim());
  }
  if (i.tareas_vencidas > 0) add(w.tareas_vencidas, `${i.tareas_vencidas} tarea(s) vencida(s)`);
  const dias = i.dias_sin_novedad ?? 0;
  if (dias <= 30) add(w.movimiento_reciente, "Novedades en los últimos 30 días");
  else if (dias > UMBRALES.dormidoDias) add(w.frio, `${dias} días sin novedades`);
  return { total: Math.round(r.reduce((s, x) => s + x.pts, 0)), razones: r };
}

// ---------------------------------------------------------------- Avance automático de etapa (reglas)
export function sugerenciaEtapa(
  i: InterestSummary,
  gestiones: Gestion[],
  hayReunion: boolean,
  hitos: Hito[] = [],
): { etapa: Etapa; razon: string } | null {
  if (i.estatus !== "activo") return null;
  const orden = ETAPA_ORDEN[i.etapa];
  if (orden < ETAPA_ORDEN.decision && hitos.includes("decision_empresa"))
    return { etapa: "decision", razon: "Se registró el logro «Decisión o anuncio» de la empresa." };
  const deAcompanamiento = hitos.find((h) => ["contacto", "reunion_agendada", "reunion_realizada", "visita", "propuesta"].includes(h));
  if (orden < ETAPA_ORDEN.acompanamiento && deAcompanamiento)
    return { etapa: "acompanamiento", razon: `Se registró el logro «${HITO_NOMBRE[deAcompanamiento]}».` };
  if (orden < ETAPA_ORDEN.acompanamiento && gestiones.some((g) => g.estatus !== "cancelada"))
    return { etapa: "acompanamiento", razon: "Hay gestiones con otros actores (DGCP, AMSDE, dependencias o cámaras)." };
  if (orden < ETAPA_ORDEN.acompanamiento && hayReunion)
    return { etapa: "acompanamiento", razon: "El historial registra reuniones, videollamadas o visitas." };
  if (orden < ETAPA_ORDEN.evaluacion && hitos.includes("info_empresa"))
    return { etapa: "evaluacion", razon: "La empresa entregó información de su proyecto." };
  if (orden < ETAPA_ORDEN.evaluacion && (i.necesidades ?? "").trim().length > 20)
    return { etapa: "evaluacion", razon: "La empresa ya planteó necesidades o solicitudes concretas." };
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
  | "registro_pde"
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
  { tipo: "registro_pde", nombre: "Pedir registro en el PDE", ayuda: "Intereses con avance que la RME no ha registrado en el Plan de Diplomacia Económica." },
  { tipo: "proponer_dormido", nombre: "Proponer pasar a Dormido", ayuda: `Más de ${UMBRALES.dormidoDias} días sin novedades. Consultar vigencia o marcar como Dormido.` },
  { tipo: "proponer_descartar", nombre: "Proponer descartar", ayuda: `Más de ${UMBRALES.descartarDias} días sin novedades.` },
];

export function accionesSugeridas(
  intereses: InterestSummary[],
  gestiones: Gestion[],
  tareas: Tarea[],
  pesos: Pesos = PESOS_PREDETERMINADOS,
  hoy = hoyISO(),
): Accion[] {
  const out: Accion[] = [];
  const porId = new Map(intereses.map((i) => [i.id, i]));

  for (const i of intereses) {
    if (i.estatus !== "activo") continue;
    const p = puntaje(i, pesos, hoy).total;
    const dias = i.dias_sin_novedad ?? 0;
    const cerrado = i.etapa === "aterrizado";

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
      if (i.etapa === "aterrizado" && i.ultimo_notice_direccion === "entrante" && dias >= UMBRALES.responderDias && dias <= UMBRALES.responderMax)
        out.push({
          clave: `resp-${i.id}`, tipo: "responder", interes: i, puntaje: p,
          titulo: `Agradecer a ${i.rme_nombre ?? "la RME"}`,
          detalle: `Último: ${i.ultimo_notice_numero} hace ${dias} días.`,
          borrador: "agradecimiento",
        });
      continue;
    }

    if (i.etapa === "identificado" && i.notices_salientes === 0 && dias <= UMBRALES.responderMax) {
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

    if (i.pipe_registro === "no_registrado" && ETAPA_ORDEN[i.etapa] >= ETAPA_ORDEN.evaluacion && i.rme_nombre)
      out.push({
        clave: `pde-${i.id}`, tipo: "registro_pde", interes: i, puntaje: p - 10,
        titulo: `Solicitar a ${i.rme_nombre} el registro en el PDE`,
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
      puntaje: puntaje(i, pesos, hoy).total + Math.min(d, 60) / 6,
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
      puntaje: (i ? puntaje(i, pesos, hoy).total : 0) + (vencida ? 30 : 0) + (t.fecha_limite ? 10 : 0),
      titulo: t.titulo,
      detalle: t.fecha_limite ? `${vencida ? "Venció" : "Vence"} el ${t.fecha_limite.split("-").reverse().join("/")}` : "Sin fecha límite",
    });
  }

  return out.filter((a) => a.interes).sort((a, b) => b.puntaje - a.puntaje);
}
