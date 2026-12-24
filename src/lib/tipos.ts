export type Etapa = "identificado" | "evaluacion" | "acompanamiento" | "decision" | "aterrizado";
export type Estatus = "activo" | "dormido" | "descartado";
export type Prioridad = "maxima" | "alta" | "media" | "baja";
export type Direccion = "entrante" | "saliente" | "terceros" | "interno";
export type Canal = "oficio" | "correo" | "whatsapp" | "llamada" | "videollamada" | "reunion" | "nota";
export type EstatusGestion = "pendiente" | "enviada" | "respondida" | "atendida" | "sin_respuesta" | "cancelada";
export type OrigenRegistro = "interes" | "aterrizaje";

/**
 * Investor journey simplificado (5 eslabones), inspirado en el embudo de gestión de prospectos de las
 * agencias de promoción de inversiones: prospecto → evaluación → acompañamiento → decisión → aterrizaje.
 */
export const ETAPAS: { id: Etapa; nombre: string; corto: string; descripcion: string; criterio: string; automatico: string }[] = [
  {
    id: "identificado",
    nombre: "1. Identificado",
    corto: "Identificado",
    descripcion: "Una RME reportó que la empresa tiene interés en invertir en México.",
    criterio: "Hay un notice de la RME con el interés, aunque todavía sea general.",
    automatico: "Todo interés nuevo empieza aquí.",
  },
  {
    id: "evaluacion",
    nombre: "2. En evaluación",
    corto: "En evaluación",
    descripcion: "La empresa evalúa a México y ya pidió algo concreto.",
    criterio: "Planteó necesidades específicas: ubicación, terrenos, incentivos, socios, permisos, financiamiento, monto o plazos.",
    automatico: "Pasa aquí cuando un notice registra necesidades o solicitudes concretas de la empresa.",
  },
  {
    id: "acompanamiento",
    nombre: "3. En acompañamiento",
    corto: "En acompañamiento",
    descripcion: "La JDE ya movió a otros actores para atender el proyecto.",
    criterio: "Hay gestiones con DGCP, AMSDE, SEDECOs, JUCI, dependencias federales o cámaras, o reuniones y visitas con autoridades.",
    automatico: "Pasa aquí cuando se registra una gestión con otro actor o una reunión, videollamada o visita.",
  },
  {
    id: "decision",
    nombre: "4. Por decidir",
    corto: "Por decidir",
    descripcion: "La empresa ya tiene lo que necesitaba y está tomando su decisión.",
    criterio: "Se entregó la información o concluyeron las reuniones; la empresa analiza internamente, o anunció su intención pero falta formalizarla.",
    automatico: "Lo sugiere la IA al leer los notices; se aplica al confirmar.",
  },
  {
    id: "aterrizado",
    nombre: "5. Aterrizada",
    corto: "Aterrizada",
    descripcion: "La inversión se concretó.",
    criterio: "La empresa confirmó o anunció la inversión: compra, construcción, inicio de operaciones o expansión. Incluye el acompañamiento posterior.",
    automatico: "Nunca se marca sola: la IA puede sugerirlo, pero una persona lo confirma (afecta el monto aterrizado).",
  },
];
export const ETAPA_NOMBRE = Object.fromEntries(ETAPAS.map((e) => [e.id, e.nombre])) as Record<Etapa, string>;
export const ETAPA_CORTO = Object.fromEntries(ETAPAS.map((e) => [e.id, e.corto])) as Record<Etapa, string>;
export const ETAPA_ORDEN = Object.fromEntries(ETAPAS.map((e, i) => [e.id, i])) as Record<Etapa, number>;

export const ESTATUS_NOMBRE: Record<Estatus, string> = {
  activo: "Activo",
  dormido: "Dormido",
  descartado: "Descartado",
};
export const ESTATUS_DESCRIPCION: Record<Estatus, string> = {
  activo: "Se le da seguimiento.",
  dormido: "Sin novedades por un periodo largo; se conserva por si se reactiva. No suma al monto en seguimiento.",
  descartado: "Cerrado sin éxito, con motivo. No suma al monto en seguimiento.",
};

export const PRIORIDAD_NOMBRE: Record<Prioridad, string> = {
  maxima: "Máxima",
  alta: "Alta",
  media: "Media",
  baja: "Baja",
};

export const CANAL_NOMBRE: Record<Canal, string> = {
  oficio: "Notice",
  correo: "Correo",
  whatsapp: "WhatsApp",
  llamada: "Llamada",
  videollamada: "Videollamada",
  reunion: "Reunión",
  nota: "Nota interna",
};

export const GESTION_NOMBRE: Record<EstatusGestion, string> = {
  pendiente: "Por enviar",
  enviada: "Enviada, sin respuesta",
  respondida: "Respondida",
  atendida: "Atendida",
  sin_respuesta: "Cerrada sin respuesta",
  cancelada: "Cancelada",
};

/** Registro en el Plan de Diplomacia Económica (PDE, antes PIPE) */
export type EstadoPDE = "no_registrado" | "preaprobado" | "aprobado" | "rechazado";
export const PDE_ESTADOS: { id: EstadoPDE; nombre: string; ayuda: string }[] = [
  { id: "no_registrado", nombre: "No registrado", ayuda: "Todavía no se envía al PDE." },
  { id: "preaprobado", nombre: "Pre-aprobado (en espera del PDE)", ayuda: "El equipo lo aprobó y lo envió para registro; falta que salga publicado en el PDE." },
  { id: "aprobado", nombre: "Registrado en el PDE", ayuda: "Salió publicado en el PDE." },
  { id: "rechazado", nombre: "Rechazado en el PDE", ayuda: "No se registró por un factor externo (fuera de periodo, ficha mal llenada, etc.)." },
];
export const PIPE_NOMBRE: Record<string, string> = Object.fromEntries(PDE_ESTADOS.map((e) => [e.id, e.nombre]));
/** Motivos frecuentes de rechazo en el PDE (sugerencias; el motivo es texto libre). */
export const MOTIVOS_RECHAZO_PDE = [
  "Se registró fuera de periodo",
  "Ficha de inversión mal llenada o incompleta",
  "Falta la carta de reconocimiento",
  "No cumple los criterios del PDE",
];

/** Tipos de notice ECO que el generador sabe redactar (derivados de los ECO reales). */
export const TIPOS_ECO: { id: string; nombre: string; destino: "rme" | "actor" | "interno"; descripcion: string }[] = [
  { id: "agradecimiento", nombre: "Agradecimiento / acuse", destino: "rme", descripcion: "Agradece el informe, toma nota y pide mantener informada a la JDE (y registrar en el PDE si aplica)." },
  { id: "seguimiento_activo", nombre: "¿Sigue vigente el interés?", destino: "rme", descripcion: "Pregunta a la RME si la empresa mantiene su interés; puede compartir recursos como el formulario de la AMPIP." },
  { id: "informe_rme", nombre: "Informe a la RME de gestiones", destino: "rme", descripcion: "Informa a la RME qué gestiones se realizaron o qué respondió una dependencia." },
  { id: "envio_contactos", nombre: "Envío de contactos", destino: "rme", descripcion: "Comparte contactos de cámaras, asociaciones o dependencias para que la RME los transmita a la empresa." },
  { id: "canalizacion_sedeco", nombre: "Canalización a SEDECOs (DGCP / AMSDE)", destino: "actor", descripcion: "Pide a la DGCP o a la AMSDE remitir el interés a las SEDECOs de los estados de interés." },
  { id: "solicitud_juci", nombre: "Solicitud a la JUCI", destino: "actor", descripcion: "Pide a la JUCI transmitir el interés a dependencias federales y gestionar reuniones." },
  { id: "reunion_dependencia", nombre: "Solicitud de reunión a dependencia", destino: "actor", descripcion: "Solicita a SE, SENER, SEMARNAT, SHCP, SICT, etc. valorar una reunión con la empresa." },
  { id: "difusion_camaras", nombre: "Difusión en cámaras y asociaciones", destino: "actor", descripcion: "Pide a una cámara o asociación difundir el interés entre sus agremiados." },
  { id: "agenda_canciller", nombre: "Valoración para Agenda Canciller", destino: "interno", descripcion: "Emite valoración positiva o negativa sobre una reunión con el canciller, con nota de contexto." },
  { id: "libre", nombre: "Otro (instrucciones libres)", destino: "rme", descripcion: "Redacta según las instrucciones que escribas." },
];

export type InterestSummary = {
  id: string;
  ref_inicial: string;
  nombre: string;
  fecha_inicio: string | null;
  rme_id: string | null;
  rme_nombre: string | null;
  cartas: number;
  rme_region: string | null;
  pais: string | null;
  sector: string | null;
  tipo_inversionista: string | null;
  tipos_inversion: string[];
  etapa: Etapa;
  estatus: Estatus;
  motivo_cierre: string | null;
  monto_usd: number | null;
  empleos: number | null;
  estados_destino: string[];
  prioridad_manual: Prioridad | null;
  plan_mexico: boolean;
  pipe_registro: string;
  pde_desde: string | null;
  pde_motivo: string | null;
  pde_edicion: string | null;
  reconocimiento: Reconocimiento | null;
  pipeable: string | null;
  descripcion_corta: string | null;
  descripcion: string | null;
  necesidades: string | null;
  ficha_url: string | null;
  carpeta_url: string | null;
  responsable_id: string | null;
  responsable_iniciales: string | null;
  proxima_fecha: string | null;
  proxima_fecha_motivo: string | null;
  notas_internas: string | null;
  origen_registro: OrigenRegistro;
  monto_aterrizado_usd: number | null;
  fecha_aterrizaje: string | null;
  resumen_ejecutivo: string | null;
  resumen_actualizado_at: string | null;
  updated_at: string;
  total_notices: number;
  notices_salientes: number;
  ultima_salida: string | null;
  ultima_entrada: string | null;
  ultimo_notice_id: string | null;
  ultimo_notice_numero: string | null;
  ultimo_notice_fecha: string | null;
  ultimo_notice_direccion: Direccion | null;
  ultimo_notice_canal: Canal | null;
  ultimo_notice_resumen: string | null;
  ultimo_notice_remitente: string | null;
  ultimo_notice_destinatarios: string | null;
  ultimo_notice_cc: string | null;
  dias_sin_novedad: number | null;
  gestiones_abiertas: number;
  gestion_mas_antigua: string | null;
  tareas_pendientes: number;
  tareas_vencidas: number;
  documentos: number;
  ultimo_notice_sin_accion: boolean;
  notices_terceros: number;
  total_hitos: number;
  ultimo_hito_fecha: string | null;
};

export type Notice = {
  id: string;
  numero: string;
  fecha: string | null;
  canal: Canal;
  direccion: Direccion;
  remitente: string | null;
  destinatarios: string | null;
  cc: string | null;
  asunto: string | null;
  resumen: string | null;
  texto: string | null;
  refs: string[];
  drive_url: string | null;
  archivo_path: string | null;
  origen: string;
  created_at: string;
  sin_accion: boolean; // lo recibido solo informa: no requiere acción de la JDE
  hito: Hito | null;
  team_members?: { iniciales: string } | null; // quién lo registró
};

export const DIRECCION_NOMBRE: Record<Direccion, string> = {
  entrante: "Recibido por la JDE",
  saliente: "Enviado por la JDE",
  terceros: "Entre terceros (la JDE no es destinataria)",
  interno: "Nota interna",
};

/** Logros del acompañamiento: resultados concretos de las gestiones de la JDE. */
export type Hito = "contacto" | "reunion_agendada" | "reunion_realizada" | "visita" | "info_empresa" | "propuesta" | "decision_empresa";
export const HITOS: { id: Hito; nombre: string; ayuda: string }[] = [
  { id: "contacto", nombre: "Contacto establecido", ayuda: "Una SEDECO, dependencia, cámara o parque industrial contactó directamente a la empresa." },
  { id: "reunion_agendada", nombre: "Reunión agendada", ayuda: "Se propuso o confirmó una reunión, videollamada o visita con la empresa." },
  { id: "reunion_realizada", nombre: "Reunión realizada", ayuda: "La reunión o videollamada con la empresa ya ocurrió." },
  { id: "visita", nombre: "Visita a México", ayuda: "La empresa visitó México, un estado o un sitio." },
  { id: "info_empresa", nombre: "La empresa entregó información", ayuda: "Ficha técnica, requerimientos, formularios o datos del proyecto." },
  { id: "propuesta", nombre: "Propuesta a la empresa", ayuda: "Se le presentaron sitios, naves, parques, incentivos o una oferta concreta." },
  { id: "decision_empresa", nombre: "Decisión o anuncio", ayuda: "La empresa eligió ubicación, anunció o confirmó la inversión." },
];
export const HITO_NOMBRE = Object.fromEntries(HITOS.map((h) => [h.id, h.nombre])) as Record<Hito, string>;

/** Una edición de un notice: valor anterior y nuevo de cada campo que cambió. */
export type NoticeEdicion = {
  id: string;
  notice_id: string;
  editado_por: string | null;
  editado_at: string;
  motivo: string | null;
  cambios: Record<string, { antes: unknown; despues: unknown }>;
  team_members?: { iniciales: string; nombre: string } | null;
};

/** Registro de una consolidación de intereses duplicados. */
export type Consolidacion = {
  id: string;
  destino_id: string;
  origen_id: string;
  origen_ref: string;
  origen_nombre: string;
  motivo: string | null;
  resultado: {
    notices?: number;
    documentos?: number;
    gestiones?: number;
    tareas?: number;
    personas?: number;
    personas_repetidas?: number;
    borradores?: number;
    historial_etapas?: number;
    campos_llenados?: string[];
    etapa?: { de: string; a: string } | null;
    estatus?: { de: string; a: string } | null;
  };
  hecho_at: string;
  team_members?: { iniciales: string; nombre: string } | null;
};

export type Gestion = {
  id: string;
  interest_id: string;
  actor: string;
  descripcion: string | null;
  fecha_envio: string | null;
  fecha_respuesta: string | null;
  estatus: EstatusGestion;
  notas: string | null;
  notice_salida_id: string | null;
  notice_respuesta_id: string | null;
};

export type Tarea = {
  id: string;
  interest_id: string | null;
  titulo: string;
  detalle: string | null;
  responsable_id: string | null;
  fecha_limite: string | null;
  estatus: "pendiente" | "hecha" | "cancelada";
  origen: string;
  created_at: string;
  completed_at: string | null;
};

export type Miembro = { id: string; nombre: string; iniciales: string; cargo: string | null; rol: "admin" | "editor" | "lector"; activo: boolean };

export type Documento = {
  id: string;
  interest_id: string | null;
  notice_id: string | null;
  categoria: "ficha" | "notice" | "anexo" | "carta" | "correo" | "otro";
  nombre: string;
  path: string | null;
  drive_id: string | null;
  drive_url: string | null;
  tipo: string | null;
  tamano: number | null;
  created_at: string;
};

export const CATEGORIA_DOC: Record<Documento["categoria"], string> = {
  ficha: "Ficha de inversión",
  notice: "Notice (PDF)",
  anexo: "Anexo",
  carta: "Carta de reconocimiento (alto impacto)",
  correo: "Correo original",
  otro: "Otro documento",
};

export type Contacto = { id: string; actor_id: string; nombre: string; puesto: string | null; correo: string | null; telefono: string | null; notas: string | null };
export type Persona = { id: string; interest_id: string; nombre: string; organizacion: string | null; cargo: string | null; correo: string | null; telefono: string | null; notas: string | null; created_at: string };

/** Tipos de comunicación para filtrar la línea de tiempo */
export type TipoComunicacion = "eco" | "rme" | "otros" | "terceros" | "whatsapp" | "llamada" | "nota";
export const TIPO_COMUNICACION: { id: TipoComunicacion; nombre: string; ayuda: string }[] = [
  { id: "eco", nombre: "ECO (JDE)", ayuda: "Notices y correos enviados por la JDE" },
  { id: "rme", nombre: "Notices de RME", ayuda: "Comunicaciones de embajadas, consulados y oficinas" },
  { id: "otros", nombre: "Dependencias y empresas", ayuda: "SE, SEDECOs, DGCP, AMSDE, cámaras, la empresa… escribiéndole a la JDE" },
  { id: "terceros", nombre: "Entre terceros", ayuda: "Comunicaciones entre otros actores derivadas de las gestiones de la JDE (p. ej. SEDECO ↔ empresa)" },
  { id: "whatsapp", nombre: "WhatsApp", ayuda: "Mensajes de WhatsApp" },
  { id: "llamada", nombre: "Llamadas y reuniones", ayuda: "Llamadas, videollamadas y reuniones" },
  { id: "nota", nombre: "Notas internas", ayuda: "Notas del equipo y reenvíos internos" },
];
export function tipoComunicacion(n: { canal: Canal; direccion: Direccion; remitente: string | null; numero: string }): TipoComunicacion {
  if (n.direccion === "interno" || n.canal === "nota") return "nota";
  if (n.canal === "whatsapp") return "whatsapp";
  if (n.canal === "llamada" || n.canal === "videollamada" || n.canal === "reunion") return "llamada";
  if (n.direccion === "saliente") return "eco";
  if (n.direccion === "terceros") return "terceros";
  const r = (n.remitente ?? "").trim();
  if (/^(Consulmex|Embamex|Oficina|Embajada|Consulado)/i.test(r)) return "rme";
  if (!r && /^[A-Z]{2,6}[-‑ ]?\d/i.test(n.numero) && !/^ECO/i.test(n.numero)) return "rme";
  return "otros";
}

/** Etiquetas que no identifican de forma única una comunicación («Nota interna 21-12-2026», «Correo SEDECO 09-12-2026»…). */
export function esEtiquetaGenerica(numero: string): boolean {
  const n = numero.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
  return /^(NOTA|COMENTARIO|CORREO|MENSAJE|WHATSAPP|WA\b|LLAMADA|VIDEOLLAMADA|REUNION|VISITA|RE:\s*(NOTA|CORREO|MENSAJE))/.test(n);
}

/** Reconocimiento de una inversión aterrizada en el PDE (requiere carta de la empresa o de la SEDECO). */
export type Reconocimiento = "registrado_pde" | "preaprobado" | "carta" | "sin_carta" | "rechazado";
export const RECONOCIMIENTOS: { id: Reconocimiento; nombre: string; ayuda: string }[] = [
  { id: "registrado_pde", nombre: "Registrada en el PDE (con carta)", ayuda: "Tiene carta de reconocimiento de la empresa o de la SEDECO; con la carta queda registrada en el PDE." },
  { id: "preaprobado", nombre: "Pre-aprobada (en espera del PDE)", ayuda: "El equipo la aprobó y la envió para registro; falta que salga publicada en el PDE." },
  { id: "sin_carta", nombre: "Sin carta", ayuda: "Todavía no hay carta de reconocimiento; sin ella no puede registrarse en el PDE." },
  { id: "rechazado", nombre: "Rechazada en el PDE", ayuda: "No se registró por un factor externo (fuera de periodo, ficha mal llenada, etc.)." },
];
// «carta» queda solo por compatibilidad con registros e historial anteriores: tener carta equivale a estar registrada en el PDE.
export const RECONOCIMIENTO_NOMBRE = { ...Object.fromEntries(RECONOCIMIENTOS.map((r) => [r.id, r.nombre])), carta: "Registrada en el PDE (con carta)" } as Record<Reconocimiento, string>;
