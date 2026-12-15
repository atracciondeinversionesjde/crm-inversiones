export type Etapa =
  | "recibido"
  | "deteccion"
  | "diagnostico"
  | "vinculacion"
  | "facilitacion"
  | "decision"
  | "concretado"
  | "postinversion";
export type Estatus = "activo" | "dormido" | "descartado";
export type Prioridad = "maxima" | "alta" | "media" | "baja";
export type Direccion = "entrante" | "saliente" | "interno";
export type Canal = "oficio" | "correo" | "whatsapp" | "llamada" | "videollamada" | "reunion" | "nota";
export type EstatusGestion = "pendiente" | "enviada" | "respondida" | "atendida" | "sin_respuesta" | "cancelada";

export const ETAPAS: { id: Etapa; nombre: string; corto: string; criterio: string }[] = [
  { id: "recibido", nombre: "0. Recibido", corto: "Recibido", criterio: "Llegó el notice inicial de la RME y la JDE aún no responde." },
  { id: "deteccion", nombre: "1. Detección", corto: "Detección", criterio: "Ya hubo acuse de la JDE; el interés es real pero aún general." },
  { id: "diagnostico", nombre: "2. Diagnóstico", corto: "Diagnóstico", criterio: "Hay requerimientos concretos: ubicación, monto, plazos, incentivos o apoyos." },
  { id: "vinculacion", nombre: "3. Vinculación", corto: "Vinculación", criterio: "Hay al menos una gestión enviada a un actor (DGCP, AMSDE, JUCI, dependencia, SEDECO, cámara)." },
  { id: "facilitacion", nombre: "4. Facilitación", corto: "Facilitación", criterio: "Hubo o está agendada una reunión o visita directa entre la empresa y autoridades." },
  { id: "decision", nombre: "5. Decisión", corto: "Decisión", criterio: "La empresa recibió lo que pidió y evalúa internamente su decisión." },
  { id: "concretado", nombre: "6. Concretado", corto: "Concretado", criterio: "La empresa anunció o confirmó la inversión." },
  { id: "postinversion", nombre: "7. Postinversión", corto: "Postinversión", criterio: "Acompañamiento posterior: permisos, expansión, cartas de reconocimiento." },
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

export const PIPE_NOMBRE: Record<string, string> = {
  aprobado: "Aprobado",
  rechazado: "Rechazado",
  no_registrado: "No registrado",
};

/** Tipos de notice ECO que el generador sabe redactar (derivados de los ECO reales). */
export const TIPOS_ECO: { id: string; nombre: string; destino: "rme" | "actor" | "interno"; descripcion: string }[] = [
  { id: "agradecimiento", nombre: "Agradecimiento / acuse", destino: "rme", descripcion: "Agradece el informe, toma nota y pide mantener informada a la JDE (y registrar en el PIPE si aplica)." },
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
  dias_sin_novedad: number | null;
  gestiones_abiertas: number;
  gestion_mas_antigua: string | null;
  tareas_pendientes: number;
  tareas_vencidas: number;
};

export type Notice = {
  id: string;
  numero: string;
  fecha: string | null;
  canal: Canal;
  direccion: Direccion;
  remitente: string | null;
  destinatarios: string | null;
  asunto: string | null;
  resumen: string | null;
  texto: string | null;
  refs: string[];
  drive_url: string | null;
  archivo_path: string | null;
  origen: string;
  created_at: string;
  team_members?: { iniciales: string } | null; // quién lo registró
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
