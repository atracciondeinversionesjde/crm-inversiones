import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ETAPAS, TIPOS_ECO } from "./tipos";

export const MODELO = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";

let cliente: Anthropic | null = null;
function claude() {
  if (!process.env.ANTHROPIC_API_KEY) throw new ErrorIA("Falta configurar ANTHROPIC_API_KEY en el servidor.");
  cliente ??= new Anthropic();
  return cliente;
}

export class ErrorIA extends Error {}

type Effort = "low" | "medium" | "high" | "xhigh" | "max";

/** Llama a Claude y devuelve un objeto validado contra el esquema. */
export async function estructurado<S extends z.ZodType>(opts: {
  esquema: S;
  sistema: string;
  contenido: Anthropic.Beta.BetaContentBlockParam[];
  effort?: Effort;
}): Promise<z.infer<S>> {
  try {
    const r = await claude().beta.messages.parse({
      model: MODELO,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: opts.effort ?? "medium", format: betaZodOutputFormat(opts.esquema) },
      system: [{ type: "text", text: opts.sistema, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: opts.contenido }],
    });
    if (r.stop_reason === "refusal") throw new ErrorIA("El modelo no pudo procesar esta solicitud. Intenta reformularla.");
    if (r.stop_reason === "max_tokens") throw new ErrorIA("La respuesta fue demasiado larga. Intenta con menos contenido.");
    if (!r.parsed_output) throw new ErrorIA("La respuesta del modelo no tuvo el formato esperado. Intenta de nuevo.");
    return r.parsed_output as z.infer<S>;
  } catch (e) {
    if (e instanceof ErrorIA) throw e;
    if (e instanceof Anthropic.AuthenticationError) throw new ErrorIA("La llave de la API de Claude no es válida.");
    if (e instanceof Anthropic.RateLimitError) throw new ErrorIA("Se alcanzó el límite de uso de la API. Intenta en un minuto.");
    if (e instanceof Anthropic.BadRequestError) throw new ErrorIA(`Solicitud rechazada por la API: ${e.message}`);
    if (e instanceof Anthropic.APIError) throw new ErrorIA(`Error de la API de Claude (${e.status}). Intenta de nuevo.`);
    throw e;
  }
}

// ======================================================================
// Contexto institucional compartido
// ======================================================================
const ETAPAS_TXT = ETAPAS.map((e) => `- ${e.id} (${e.nombre}): ${e.descripcion} ${e.criterio}`).join("\n");

export const CONTEXTO = `Trabajas para la Dirección de Atracción de Inversiones de la Jefatura de Unidad de Diplomacia Económica (JDE) de la Secretaría de Relaciones Exteriores (SRE) de México.

Cómo funciona el proceso:
- Las Representaciones de México en el Exterior (RMEs: embajadas "Embamex", consulados "Consulmex" y oficinas) reportan intereses de inversión de empresas extranjeras mediante "notices" (correos institucionales numerados).
- La referencia de un notice de una RME empieza con un prefijo de 3 a 4 letras según su origen (MBI = Consulmex Mumbai, VNM = Embamex Vietnam, ISR = Embamex Israel, CE-JAP = Embamex Japón, GBR/GRB = Reino Unido, LAN = Los Ángeles, etc.), seguido de un número.
- Los notices que envía la JDE empiezan con "ECO/NNNN/AAAA" (Económico).
- Cada notice cita sus antecedentes en una línea "Ref.:" con el formato "NUMERO (DD.MM.AAAA); NUMERO (DD.MM.AAAA)". Esa cadena es la forma más confiable de ligar un notice con un interés previo.
- Cada interés se identifica por el número del notice con el que inició ("notice inicial").
- La JDE canaliza los intereses a: DGCP (Dirección General de Coordinación Política, enlace con estados), AMSDE (Asociación Mexicana de Secretarías de Desarrollo Económico), SEDECOs estatales, JUCI (Jefatura de Unidad de Coordinación Intersectorial, enlace con dependencias federales), dependencias federales (SE, SENER, SEMARNAT, SHCP, SICT, Salud, Pemex, etc.), cámaras y asociaciones (AMPIP, AMIA, AMID, CANIETI, CMIC, CANACINTRA, FEMIA, etc.) y la Agenda del Canciller.
- El seguimiento también ocurre por WhatsApp con los agregados económicos de las RMEs, por llamadas y videollamadas.
- Las RMEs deben registrar los intereses en el PDE (Plan de Diplomacia Económica, antes llamado PIPE).

Etapas del proceso de inversión:
${ETAPAS_TXT}
Estatus independientes de la etapa: activo, dormido (sin novedades por largo tiempo, se conserva), descartado (cerrado sin éxito, con motivo).`;

// ======================================================================
// 1) Extracción de capturas (texto, PDF, imágenes de WhatsApp, correos)
// ======================================================================
/** Forma normalizada (con null) que usa el resto del CRM. */
const EsquemaExtraccionNormal = z.object({
  resumen_general: z.string().describe("Una o dos frases sobre qué es este material."),
  notices: z
    .array(
      z.object({
        numero: z.string().describe("Número del notice (p. ej. MBI00844, ECO/2970/2026). Para WhatsApp: 'Mensaje WA DD-MM-AAAA'. Para llamadas: 'Llamada DD-MM-AAAA'."),
        fecha: z.string().nullable().describe("AAAA-MM-DD"),
        canal: z.enum(["oficio", "correo", "whatsapp", "llamada", "videollamada", "reunion", "nota"]),
        direccion: z.enum(["entrante", "saliente", "terceros", "interno"]),
        sin_accion: z.boolean(),
        hito: z.enum(["contacto", "reunion_agendada", "reunion_realizada", "visita", "info_empresa", "propuesta", "decision_empresa"]).nullable(),
        origen_gestion: z.string().nullable(),
        remitente: z.string().nullable().describe("Nombre corto: 'Consulmex Mumbai', 'Embamex Vietnam', 'JDE', 'SE', 'AMSDE'…"),
        destinatarios: z.string().nullable().describe("Nombres cortos separados por coma, sin correos."),
        cc: z.string().nullable(),
        asunto: z.string().nullable(),
        resumen: z.string().describe("Resumen de 2 a 5 frases en el estilo de la bitácora de la JDE: en tercera persona y en pasado, con los datos concretos (montos, fechas, estados, nombres de contraparte, solicitudes)."),
        refs: z.array(z.string()).describe("Números citados en la línea 'Ref.:' o mencionados como antecedentes, sin la fecha."),
        empresas: z.array(z.string()).describe("Empresas o inversionistas de los que trata este notice."),
      }),
    )
    .describe("Cada comunicación distinta del material. Un hilo de correo o una conversación de WhatsApp de varios días puede contener varias."),
  interes: z.object({
    nombre: z.string().nullable().describe("Nombre del inversionista principal."),
    pais: z.string().nullable(),
    sector: z.string().nullable().describe("Uno o más del catálogo, separados por coma."),
    tipo_inversionista: z.string().nullable(),
    tipos_inversion: z.array(z.string()),
    monto_usd: z.number().nullable().describe("Monto estimado en dólares (convierte si viene en otra moneda e indícalo en notas)."),
    empleos: z.number().nullable(),
    estados_destino: z.array(z.string()).describe("Entidades federativas de México de interés."),
    descripcion_corta: z.string().nullable().describe("Una o dos frases: qué empresa es y qué quiere hacer en México."),
    necesidades: z.string().nullable().describe("Requerimientos o solicitudes concretas de la empresa."),
    plan_mexico: z.boolean().nullable().describe("true si el proyecto está en sectores estratégicos del Plan México."),
    rme: z.string().nullable().describe("RME que reporta, con el nombre corto (p. ej. 'Consulmex Mumbai')."),
    proxima_fecha: z.string().nullable().describe("AAAA-MM-DD de la próxima visita, reunión o plazo relevante, si se menciona."),
    proxima_fecha_motivo: z.string().nullable(),
  }),
  coincidencia: z.object({
    ref_inicial: z.string().nullable().describe("Si el material pertenece a un interés existente del catálogo, su referencia inicial EXACTA del catálogo; si no, null."),
    confianza: z.enum(["alta", "media", "baja"]),
    razon: z.string(),
  }),
  intereses_adicionales: z.array(z.string()).describe("Otras empresas del mismo material que deberían registrarse como intereses separados."),
  etapa_sugerida: z.enum(["identificado", "evaluacion", "acompanamiento", "decision", "aterrizado"]).nullable(),
  estatus_sugerido: z.enum(["activo", "dormido", "descartado"]).nullable(),
  justificacion_etapa: z.string().nullable(),
  tareas_sugeridas: z.array(z.object({ titulo: z.string(), detalle: z.string().nullable() })).describe("Acciones concretas que la JDE debería hacer a partir de este material."),
  gestiones: z
    .array(z.object({ actor: z.string(), descripcion: z.string(), estatus: z.enum(["enviada", "respondida", "atendida"]) }))
    .describe("Solicitudes hechas a actores distintos de la RME (DGCP, AMSDE, SE, SEDECO X, cámaras…) que aparecen en el material, y si ya fueron respondidas."),
  notas: z.string().nullable().describe("Dudas, ambigüedades o datos que conviene verificar."),
  es_tema_inversion: z.boolean().describe("true si el material trata de un interés o proyecto de inversión (o de su seguimiento); false si es publicidad, un aviso automático, un tema ajeno, etc."),
  personas: z.array(z.object({ nombre: z.string(), organizacion: z.string().nullable(), cargo: z.string().nullable(), correo: z.string().nullable(), telefono: z.string().nullable() })),
  anexos_de_notice: z
    .number()
    .nullable()
    .describe("Índice (empezando en 0) del elemento de 'notices' al que pertenecen los archivos adjuntos; normalmente el notice más reciente que menciona anexos o fichas. null si no hay adjuntos."),
});
export type Extraccion = z.infer<typeof EsquemaExtraccionNormal>;

/*
 * Forma que se pide a Claude. La API admite pocos campos opcionales (null) en un esquema,
 * así que aquí los datos ausentes se expresan como "" (texto), 0 (números) o -1 (índices),
 * y normalizarExtraccion() los convierte a null.
 */
const T = (d: string) => z.string().describe(`${d} Cadena vacía si no aparece.`);
/*
 * La API compila el esquema en una gramática con un límite de tamaño. Las opciones cerradas
 * (enums) y los campos que admiten null la hacen crecer mucho, sobre todo dentro de listas,
 * así que aquí se piden como texto libre con las opciones en la descripción, y
 * normalizarExtraccion() las valida y pone un valor por omisión si la respuesta no coincide.
 */
const CANALES = ["oficio", "correo", "whatsapp", "llamada", "videollamada", "reunion", "nota"] as const;
const DIRECCIONES_IA = ["entrante", "informativo", "saliente", "terceros", "interno"] as const;
const HITOS_IDS = ["contacto", "reunion_agendada", "reunion_realizada", "visita", "info_empresa", "propuesta", "decision_empresa"] as const;
const CONFIANZAS = ["alta", "media", "baja"] as const;
const ETAPAS_IDS = ["identificado", "evaluacion", "acompanamiento", "decision", "aterrizado"] as const;
const ESTATUS_IDS = ["activo", "dormido", "descartado"] as const;
const ESTATUS_GESTION = ["enviada", "respondida", "atendida"] as const;
const O = (opciones: readonly string[], d: string, vacio = false) =>
  z.string().describe(`${d} Exactamente uno de: ${opciones.join(", ")}.${vacio ? " Cadena vacía si no aplica." : ""}`);
function elegir<T extends string>(v: string, opciones: readonly T[]): T | null;
function elegir<T extends string>(v: string, opciones: readonly T[], defecto: T): T;
function elegir<T extends string>(v: string, opciones: readonly T[], defecto: T | null = null): T | null {
  const k = (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  return (opciones as readonly string[]).includes(k) ? (k as T) : defecto;
}

export const EsquemaExtraccion = z.object({
  resumen_general: z.string().describe("Una o dos frases sobre qué es este material."),
  notices: z
    .array(
      z.object({
        numero: z.string().describe("Número del notice (p. ej. MBI00844, ECO/2970/2026). Para WhatsApp: 'Mensaje WA DD-MM-AAAA'. Para llamadas: 'Llamada DD-MM-AAAA'."),
        fecha: T("AAAA-MM-DD."),
        canal: O(CANALES, "Canal de la comunicación."),
        direccion: O(
          DIRECCIONES_IA,
          "saliente si lo envía la JDE / Diplomacia Económica (ieg@sre.gob.mx); entrante si va dirigido a la JDE (en Para) y le pide algo o espera respuesta; informativo si va dirigido a la JDE pero solo informa o agradece y no le pide nada; terceros si es entre otros actores y la JDE no es destinataria directa (va en copia o no aparece), p. ej. una SEDECO escribiéndole a la empresa; interno si es una nota del equipo.",
        ),
        hito: O(HITOS_IDS, "Logro que representa esta comunicación, si lo hay: contacto (una SEDECO, dependencia, cámara o parque contactó a la empresa), reunion_agendada, reunion_realizada, visita (la empresa visitó México o un sitio), info_empresa (la empresa entregó ficha, requerimientos o datos), propuesta (se le presentaron sitios, naves, incentivos u oferta), decision_empresa (eligió ubicación o anunció la inversión).", true),
        remitente: T("Nombre corto: 'Consulmex Mumbai', 'Embamex Vietnam', 'JDE', 'SE', 'AMSDE'…"),
        destinatarios: T("Nombres cortos de los destinatarios directos (Para), separados por coma, sin correos."),
        cc: T("Nombres cortos de quienes van en copia (CC), separados por coma, sin correos."),
        asunto: T("Asunto."),
        resumen: z.string().describe("Resumen de 2 a 5 frases en el estilo de la bitácora de la JDE: en tercera persona y en pasado, con los datos concretos (montos, fechas, estados, nombres de contraparte, solicitudes)."),
        refs: z.array(z.string()).describe("Números citados en la línea 'Ref.:' o mencionados como antecedentes, sin la fecha. Si la comunicación es resultado de una gestión previa de la JDE y no se conoce el número del notice de la JDE que la originó, agrega 'GESTION:<actor al que la JDE se lo pidió>' (p. ej. 'GESTION:AMSDE')."),
        empresas: z.array(z.string()).describe("Empresas o inversionistas de los que trata este notice."),
      }),
    )
    .describe("Cada comunicación distinta del material. Un hilo de correo o una conversación de WhatsApp de varios días puede contener varias."),
  interes: z.object({
    nombre: T("Nombre del inversionista principal."),
    pais: T("País de origen."),
    sector: T("Uno o más del catálogo, separados por coma."),
    tipo_inversionista: T("Empresa, Fondo de inversiones, Banco, Asociación, Inversionista individual u Otro."),
    tipos_inversion: z.array(z.string()),
    monto_usd: z.number().describe("Monto estimado en dólares (convierte si viene en otra moneda e indícalo en notas). 0 si no se menciona."),
    empleos: z.number().describe("Empleos estimados. 0 si no se menciona."),
    estados_destino: z.array(z.string()).describe("Entidades federativas de México de interés."),
    descripcion_corta: T("Una o dos frases: qué empresa es y qué quiere hacer en México."),
    necesidades: T("Requerimientos o solicitudes concretas de la empresa."),
    plan_mexico: z.boolean().describe("true si el proyecto está en sectores estratégicos del Plan México."),
    rme: T("RME que reporta, con el nombre corto (p. ej. 'Consulmex Mumbai')."),
    proxima_fecha: T("AAAA-MM-DD de la próxima visita, reunión o plazo relevante."),
    proxima_fecha_motivo: T("Qué ocurre en la próxima fecha."),
  }),
  coincidencia: z.object({
    ref_inicial: T("Si el material pertenece a un interés existente del catálogo, su referencia inicial EXACTA del catálogo."),
    confianza: O(CONFIANZAS, "Confianza de la coincidencia."),
    razon: z.string(),
  }),
  intereses_adicionales: z.array(z.string()).describe("Otras empresas del mismo material que deberían registrarse como intereses separados."),
  etapa_sugerida: O(ETAPAS_IDS, "Etapa sugerida.", true),
  estatus_sugerido: O(ESTATUS_IDS, "Estatus sugerido.", true),
  justificacion_etapa: T("Por qué esa etapa."),
  tareas_sugeridas: z.array(z.object({ titulo: z.string(), detalle: T("Detalle.") })).describe("Acciones concretas que la JDE debería hacer a partir de este material."),
  gestiones: z
    .array(z.object({ actor: z.string(), descripcion: z.string(), estatus: O(ESTATUS_GESTION, "Estado de la solicitud.") }))
    .describe("Solicitudes hechas a actores distintos de la RME (DGCP, AMSDE, SE, SEDECO X, cámaras…) que aparecen en el material, y si ya fueron respondidas."),
  notas: T("Dudas, ambigüedades o datos que conviene verificar."),
  es_tema_inversion: z.boolean().describe("true si el material trata de un interés o proyecto de inversión (o de su seguimiento); false si es publicidad, un aviso automático, un tema ajeno, etc."),
  personas: z
    .array(
      z.object({
        nombre: z.string().describe("Nombre de la persona."),
        organizacion: T("Organización: empresa, RME, dependencia, SEDECO, cámara…"),
        cargo: T("Puesto o cargo."),
        correo: T("Correo electrónico."),
        telefono: T("Teléfono."),
      }),
    )
    .describe("Personas relevantes para este interés que aparecen en el material (remitentes, destinatarios, copias o mencionadas): directivos de la empresa, funcionarios de RME, dependencias, SEDECOs, cámaras. No incluyas al equipo de la JDE ni buzones genéricos sin nombre de persona."),
  anexos_de_notice: z
    .number()
    .describe("Índice (empezando en 0) del elemento de 'notices' al que pertenecen los archivos adjuntos; normalmente el notice más reciente que menciona anexos o fichas. -1 si no hay adjuntos."),
});

const nulo = (v: string) => (v && v.trim() ? v.trim() : null);
const num = (v: number) => (typeof v === "number" && isFinite(v) && v > 0 ? v : null);

/** Convierte la respuesta de Claude a la forma con null que usa el CRM. */
export function normalizarExtraccion(e: z.infer<typeof EsquemaExtraccion>): Extraccion {
  return {
    ...e,
    etapa_sugerida: elegir(e.etapa_sugerida, ETAPAS_IDS),
    estatus_sugerido: elegir(e.estatus_sugerido, ESTATUS_IDS),
    gestiones: e.gestiones.map((g) => ({ ...g, estatus: elegir(g.estatus, ESTATUS_GESTION, "enviada") })),
    notices: e.notices.map((n) => {
      const dir = elegir(n.direccion, DIRECCIONES_IA, "entrante");
      const gestion = n.refs.find((r) => /^GESTI[OÓ]N\s*:/i.test(r));
      const refs = n.refs.filter((r) => r !== gestion);
      return {
        ...n,
        refs,
        canal: elegir(n.canal, CANALES, "correo"),
        direccion: dir === "informativo" ? ("entrante" as const) : dir,
        sin_accion: dir === "informativo",
        hito: elegir(n.hito, HITOS_IDS),
        origen_gestion: gestion ? gestion.replace(/^GESTI[OÓ]N\s*:\s*/i, "").trim() || null : null,
        fecha: nulo(n.fecha), remitente: nulo(n.remitente), destinatarios: nulo(n.destinatarios), cc: nulo(n.cc), asunto: nulo(n.asunto),
      };
    }),
    personas: e.personas
      .filter((p) => p.nombre.trim())
      .map((p) => ({ nombre: p.nombre.trim(), organizacion: nulo(p.organizacion), cargo: nulo(p.cargo), correo: nulo(p.correo), telefono: nulo(p.telefono) })),
    interes: {
      ...e.interes,
      nombre: nulo(e.interes.nombre),
      pais: nulo(e.interes.pais),
      sector: nulo(e.interes.sector),
      tipo_inversionista: nulo(e.interes.tipo_inversionista),
      monto_usd: num(e.interes.monto_usd),
      empleos: num(e.interes.empleos),
      descripcion_corta: nulo(e.interes.descripcion_corta),
      necesidades: nulo(e.interes.necesidades),
      rme: nulo(e.interes.rme),
      proxima_fecha: nulo(e.interes.proxima_fecha),
      proxima_fecha_motivo: nulo(e.interes.proxima_fecha_motivo),
    },
    coincidencia: { ...e.coincidencia, confianza: elegir(e.coincidencia.confianza, CONFIANZAS, "baja"), ref_inicial: nulo(e.coincidencia.ref_inicial) },
    justificacion_etapa: nulo(e.justificacion_etapa),
    tareas_sugeridas: e.tareas_sugeridas.map((t) => ({ titulo: t.titulo, detalle: nulo(t.detalle) })),
    notas: nulo(e.notas),
    anexos_de_notice: e.anexos_de_notice >= 0 && e.anexos_de_notice < e.notices.length ? Math.floor(e.anexos_de_notice) : null,
  };
}

export function sistemaExtraccion(catalogo: string, hoy: string) {
  return `${CONTEXTO}

Tu tarea: leer material que un integrante del equipo capturó (correo pegado, PDF de un notice con anexos, capturas de pantalla de WhatsApp, notas) y extraer la información estructurada para el CRM.

Reglas:
- Todo en español de México, con la redacción sobria de la Cancillería.
- No inventes datos. Si algo no aparece, usa cadena vacía, 0 o una lista vacía, según el campo. Si infieres algo (p. ej. el año de un mensaje de WhatsApp), dilo en "notas".
- Las fechas van en formato AAAA-MM-DD. Hoy es ${hoy}; en capturas de WhatsApp sin año, asume el año más reciente que no quede en el futuro.
- En WhatsApp, identifica quién habla: el equipo de la JDE es la parte que escribe a la RME o al agregado.
- Un correo reenviado puede traer un hilo completo: registra cada mensaje del hilo como un notice distinto, en orden cronológico, con su propio número, fecha, remitente y resumen. El reenvío en sí (la persona del equipo que manda el correo al CRM) no es un notice; solo si agrega comentarios propios, regístralos como una nota interna.
- Si un mensaje no tiene número de notice (por ejemplo, un correo de una empresa o de una dependencia), usa como número "Correo <remitente> DD-MM-AAAA".
- Para decidir si pertenece a un interés existente, usa primero las referencias (números de notice) y después el nombre de la empresa. Usa la referencia inicial EXACTA como aparece en el catálogo. Si no hay coincidencia clara, deja la referencia vacía.
- La etapa sugerida debe reflejar el estado del interés DESPUÉS de este material, según las definiciones de etapas. Sugiere "aterrizado" solo si la empresa confirmó o anunció la inversión.
- Distingue destinatarios directos (Para) de copias (CC). Si una dependencia o la empresa responde con la RME en copia, la RME ya está enterada.
- Dirección: "entrante" solo si el mensaje va dirigido a la JDE. Si es entre otros actores (una SEDECO o un parque escribiéndole a la empresa, la empresa respondiéndoles, una SEDECO escribiéndole a la AMSDE, la RME agradeciendo a otra área) y la JDE solo va en copia o ni aparece, es "terceros": muestra avance, pero no le pide nada a la JDE.
- Usa "informativo" (en vez de "entrante") para lo dirigido a la JDE que solo informa o agradece ("gracias, los mantendremos informados", acuses) y no requiere que la JDE haga nada.
- Marca un hito solo cuando hay un avance concreto del acompañamiento (contacto efectivo con la empresa, reunión propuesta o realizada, visita, información entregada por la empresa, propuesta de sitios o incentivos, decisión). Un simple reenvío o acuse no es hito.
- Si la comunicación es resultado de una gestión de la JDE, procura que el número del notice de la JDE que la originó esté en refs; si no se conoce, agrega en refs "GESTION:<actor>" (el actor al que la JDE se lo pidió). Cuando una gestión tuvo resultado, inclúyela también en "gestiones" con estatus "respondida" o "atendida".

Catálogo de intereses existentes (referencia inicial | inversionista | RME | país | números de notice conocidos):
${catalogo}`;
}

// ======================================================================
// 2) Borradores de notices ECO
// ======================================================================
export const EsquemaBorrador = z.object({
  asunto: z.string().describe("Solo la parte descriptiva del asunto, sin 'ECO/NNNN/AAAA.-'. Ej.: 'Seguimiento al interés de inversión de la empresa Molemab'."),
  cuerpo: z.string().describe("El texto completo del notice, desde 'Ciudad de México, a …' hasta 'Jefatura de Unidad de Diplomacia Económica' (y anexos si aplica)."),
  para_revisar: z.array(z.string()).describe("Puntos que la persona debe verificar o completar antes de enviar (datos inciertos, nombres de contacto, anexos)."),
});
export type Borrador = z.infer<typeof EsquemaBorrador>;

export function sistemaBorrador(ejemplos: { numero: string | null; asunto: string | null; texto: string }[]) {
  const ej = ejemplos
    .map((e, k) => `<ejemplo ${k + 1}>\nAsunto: ${e.numero ?? "ECO/NNNN/AAAA"}.- ${e.asunto ?? ""}\n\n${e.texto}\n</ejemplo ${k + 1}>`)
    .join("\n\n");
  return `${CONTEXTO}

Tu tarea: redactar el primer borrador de un notice ECO de la JDE para dar seguimiento a un interés de inversión, con el lenguaje, la estructura y el tipo de acciones de los notices reales del equipo.

Estructura obligatoria del cuerpo:
1. "Ciudad de México, a [fecha en letras]" (usa la fecha que se te indique).
2. Línea "Ref.:" EXACTAMENTE como se te proporciona (no la modifiques ni agregues números).
3. Párrafo de apertura según el tipo: "Se agradece el oportuno informe remitido por esa Embajada/ese Consulado…", "Se hace referencia a la comunicación…", "Se hace de su conocimiento que…", "En atención a su comunicación de referencia…".
4. Desarrollo con los datos concretos del interés ("De acuerdo con la información proporcionada…"): empresa, a qué se dedica, qué quiere hacer, monto, estados, necesidades.
5. La solicitud o acción, con fórmulas como "En atención a lo anterior, se solicita atentamente…", "se pone a consideración de esa Secretaría valorar…", "se agradecerá a ese Consulado informar…".
6. Cierre: "Esta Jefatura de Unidad se mantiene atenta para brindar cualquier apoyo adicional que se requiera." y "Sin otro particular, reciba un cordial saludo." (en valoraciones a la Agenda del Canciller: "Sin otro particular, aprovecho la ocasión para enviarle un cordial saludo.").
7. "Atentamente," y "Jefatura de Unidad de Diplomacia Económica".
8. Si hay anexos, "Anexos [n]:" con la lista.

Reglas de estilo:
- Trato institucional: "esa Embajada", "ese Consulado", "esa Representación", "esa Secretaría", "esa Dirección General"; la JDE se refiere a sí misma como "esta Jefatura de Unidad".
- Tono sobrio, preciso y cordial. Oraciones completas, sin viñetas salvo para listas de contactos, documentos o delegaciones.
- Usa solo datos que aparezcan en el contexto. Si falta un dato necesario (un nombre, una fecha, un contacto), déjalo entre corchetes, p. ej. [nombre del contacto], y anótalo en "para_revisar".
- Cuando el destinatario es una RME, suele pedirse mantener informada a la JDE, dar seguimiento puntual o registrar en el PDE cuando aplica; cuando es una dependencia o cámara, se presenta brevemente a la empresa y su proyecto y se pide valorar una reunión, transmitir el interés o difundirlo.
- No incluyas el bloque de iniciales (p. ej. FHG/ADS/JOEA): lo agrega el sistema.
- Montos: "25 millones de dólares", "1,500 millones de pesos".

Ejemplos reales del tipo solicitado (imita su estructura y registro, no copies sus datos):

${ej}`;
}

export function tipoEcoNombre(id: string) {
  return TIPOS_ECO.find((t) => t.id === id)?.nombre ?? id;
}

// ======================================================================
// 3) Análisis de un interés
// ======================================================================
export const EsquemaAnalisis = z.object({
  situacion: z.string().describe("Dos a cuatro frases: dónde está el interés hoy y qué está pendiente."),
  etapa_sugerida: z.enum(["identificado", "evaluacion", "acompanamiento", "decision", "aterrizado"]),
  estatus_sugerido: z.enum(["activo", "dormido", "descartado"]),
  justificacion: z.string().describe("Por qué esa etapa y estatus, citando la evidencia (número de notice y fecha)."),
  turno: z.enum(["jde", "rme", "dependencia", "empresa", "nadie"]).describe("Quién debe mover la siguiente pieza ('nadie' si ya se respondió con la RME en copia y solo hay que esperar)."),
  siguientes_pasos: z
    .array(
      z.object({
        accion: z.string(),
        quien: z.string().describe("JDE, la RME, la DGCP, la SE…"),
        tipo_eco: z.enum(["agradecimiento", "seguimiento_activo", "informe_rme", "envio_contactos", "canalizacion_sedeco", "solicitud_juci", "reunion_dependencia", "difusion_camaras", "agenda_canciller", "whatsapp", "ninguno"]),
        urgencia: z.enum(["alta", "media", "baja"]),
      }),
    )
    .describe("De uno a cuatro pasos concretos, el primero el más importante."),
  datos_faltantes: z.array(z.string()).describe("Información clave que falta (monto, estados, plazos, contacto…)."),
  riesgos: z.array(z.string()),
  mensaje_whatsapp: z.string().nullable().describe("Si conviene tocar base informalmente, un mensaje breve y cordial para el agregado económico de la RME."),
});
export type Analisis = z.infer<typeof EsquemaAnalisis>;

export function sistemaAnalisis(hoy: string) {
  return `${CONTEXTO}

Tu tarea: revisar el expediente completo de un interés de inversión (datos, notices, gestiones y tareas) y recomendar con criterio de un director de atracción de inversiones cuál es su etapa real, si sigue activo y qué hacer a continuación para que avance. Hoy es ${hoy}.

Criterios:
- Sé concreto y accionable; cita números de notice y fechas.
- Si lleva más de 120 días sin novedades y ya se preguntó a la RME sin respuesta, considera "dormido"; si hay evidencia de que no prosperará, "descartado".
- Si la última comunicación es de la RME o de una dependencia y no se ha respondido, el primer paso es responder.
- Prefiere las acciones que el equipo realmente usa: agradecer y pedir mantener informada a la JDE, preguntar si sigue vigente (compartiendo el formulario AMPIP si se busca ubicación), canalizar a SEDECOs vía DGCP/AMSDE, pedir a la JUCI gestiones federales, solicitar reuniones a dependencias, difundir en cámaras, pedir registro en el PDE, tocar base por WhatsApp con el agregado.`;
}

// ======================================================================
// 4) Resumen semanal
// ======================================================================
export const EsquemaBriefing = z.object({
  resumen: z.string().describe("Tres a cinco frases con el panorama de la semana."),
  prioridades: z
    .array(z.object({ interes: z.string(), por_que: z.string(), accion: z.string() }))
    .describe("Las 5 a 8 acciones más importantes de la semana, en orden."),
  alertas: z.array(z.string()).describe("Riesgos: intereses grandes que se enfrían, gestiones atoradas, fechas próximas."),
});
export type Briefing = z.infer<typeof EsquemaBriefing>;

export const SISTEMA_BRIEFING = `${CONTEXTO}

Tu tarea: a partir de la lista de acciones sugeridas por las reglas del CRM y del resumen del portafolio, escribir el plan de trabajo de la semana para el director de atracción de inversiones. Prioriza por impacto (monto, avance, alineación al Plan México) y por urgencia (fechas próximas, contrapartes esperando respuesta, gestiones atoradas). Sé breve y directo.`;

// ======================================================================
// 5) Resumen ejecutivo de un interés
// ======================================================================
export const EsquemaResumen = z.object({
  resumen: z
    .string()
    .describe("Resumen ejecutivo de 3 a 5 frases: quién es la empresa y qué quiere hacer en México (monto, estados, sector), qué se ha hecho (gestiones y reuniones clave, con fechas) y en qué va ahora (siguiente paso o en qué está detenido)."),
});
export function sistemaResumen(hoy: string) {
  return `${CONTEXTO}

Tu tarea: escribir el resumen ejecutivo de un interés de inversión para un alto funcionario que lo leerá en 20 segundos. Hoy es ${hoy}.
Reglas: español sobrio de la Cancillería; datos concretos (montos, fechas, estados, dependencias); sin viñetas; sin inventar; si algo no se sabe, no lo menciones.`;
}

// ======================================================================
// 6) Preguntas libres sobre el CRM
// ======================================================================
export const EsquemaSeleccion = z.object({
  refs: z.array(z.string()).describe("Referencias iniciales EXACTAS del catálogo de los intereses que hacen falta revisar a detalle para responder (máximo 6). Vacío si la pregunta es de totales o del portafolio en general."),
});
export const EsquemaRespuesta = z.object({
  respuesta: z.string().describe("Respuesta directa en español, en párrafos breves o una lista corta. Menciona los intereses por su nombre."),
  intereses: z.array(z.string()).describe("Referencias iniciales EXACTAS de los intereses mencionados en la respuesta."),
});
export function sistemaPregunta(hoy: string) {
  return `${CONTEXTO}

Tu tarea: responder preguntas del equipo sobre su CRM de intereses de inversión, con base únicamente en los datos que se te dan. Hoy es ${hoy}.
Reglas:
- Responde primero lo que se pregunta, con datos concretos (fechas, montos, notices, actores). Si la pregunta es de totales, haz las cuentas con la tabla del portafolio y explica qué incluiste.
- Distingue intereses en seguimiento (activos, no aterrizados), inversiones aterrizadas que vinieron de un interés reportado, y aterrizadas reportadas directamente (origen "aterrizaje").
- Si los datos no alcanzan para responder, dilo y sugiere qué revisar.
- No inventes. No uses markdown complejo: párrafos y, si ayuda, una lista con guiones.`;
}

// ======================================================================
// Auditoría de registros recientes
// ======================================================================
export const EsquemaAuditoria = z.object({
  hallazgos: z
    .array(
      z.object({
        numero: z.string().describe("Número exacto de la comunicación con el posible error, tal como aparece en la lista."),
        interes: z.string().describe("Nombre exacto del interés al que hoy está ligada, tal como aparece en la lista."),
        problema: z.string().describe("Qué parece estar mal, en una o dos frases."),
        empresa_correcta: T("Si la comunicación parece ser de otra empresa, su nombre."),
      }),
    )
    .describe("Solo errores probables de registro. Lista vacía si todo está bien."),
});

export function sistemaAuditoria() {
  return `Eres el control de calidad del CRM de atracción de inversiones de la Jefatura de Unidad de Diplomacia Económica (JDE) de la SRE.
Recibes las comunicaciones registradas recientemente, cada una con el interés de inversión al que quedó ligada.
Busca errores de registro probables:
- La comunicación trata de una empresa distinta a la del interés al que está ligada (el error más grave).
- La dirección no cuadra con remitente y destinatarios (por ejemplo, la JDE envía algo marcado como recibido, o algo entre terceros marcado como dirigido a la JDE).
- La fecha no es creíble o contradice el texto.
- El resumen contradice el asunto o el número.
No reportes estilo, redacción ni datos faltantes. Si una comunicación trata de varias empresas y está ligada a una de ellas, no es error. Ante la duda, no la reportes.`;
}
