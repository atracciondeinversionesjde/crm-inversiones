import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hoyISO, sumarDias } from "./formato";
import { esEtiquetaGenerica } from "./tipos";

/**
 * Revisión de posibles errores de registro. Reglas sin IA, calculadas al vuelo (siempre al día).
 * Lo que el equipo descarta («Está bien») se guarda en la tabla revisiones y no vuelve a aparecer.
 */
export type TipoRevision =
  | "otra_empresa"
  | "notice_duplicado"
  | "remitente_jde"
  | "aterrizada_sin_monto"
  | "aterrizada_sin_fecha"
  | "fecha_futura"
  | "posible_duplicado"
  | "pde_en_espera"
  | "ia";

export type Revision = {
  clave: string;
  tipo: TipoRevision;
  origen: "regla" | "ia";
  titulo: string;
  detalle: string;
  interestId: string | null;
  interesNombre: string | null;
  noticeId: string | null;
  noticeNumero: string | null;
  sugerencia: { interestId?: string; nombre?: string; empresa?: string } | null;
};

export const TIPO_REVISION: Record<TipoRevision, string> = {
  otra_empresa: "La comunicación parece ser de otra empresa",
  notice_duplicado: "Comunicación registrada dos veces",
  remitente_jde: "Marcada como recibida, pero la envió la JDE",
  aterrizada_sin_monto: "Inversión aterrizada sin monto",
  aterrizada_sin_fecha: "Inversión aterrizada sin fecha de aterrizaje",
  fecha_futura: "Fecha en el futuro",
  posible_duplicado: "Posible interés duplicado",
  pde_en_espera: "Pre-aprobado hace tiempo y no ha salido en el PDE",
  ia: "Hallazgo de la auditoría con IA",
};

// Palabras que no sirven para identificar a una empresa (comunes, países, formas jurídicas)
const COMUNES = new Set(
  (
    "de del la el los las and the for co ltd inc sa cv llc llp srl spa ag bv group grupo company compania corporation corp limited international industries industrial " +
    "gmbh pvt private holdings holding technologies technology tech mexico mexicana mexicano latinoamericana latam america americas solutions global energy systems " +
    "foods food oficina fondo empresa empresas inversiones inversion investment investments invest capital partners consulting servicios services forma prime " +
    "new nueva nuevo north northern south southern east west asia pacific europe canada china india japon japan corea korea espana spain francia france alemania " +
    "germany italia italy brasil brazil chile peru colombia argentina australia vietnam taiwan turquia israel suiza suecia finlandia dinamarca holanda " +
    "motors motor automotive auto electric electrical power energia medical pharma bank banco research advanced material materials manufacturing engineering " +
    "development developers desarrollo infra trading logistics plastics steel minerales mining minera chubu shanghai shenzhen tianjin zhejiang anhui beijing"
  ).split(" "),
);
const sinAcentos = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Palabra que identifica a la empresa: la primera significativa del nombre principal (antes de «/» o «(»). */
function palabraClave(nombre: string): string | null {
  const base = sinAcentos(nombre.split(/[/(]/)[0]);
  const w = base.match(/[A-Za-z0-9]+/g)?.find((x) => x.length >= 4 && !COMUNES.has(x.toLowerCase()));
  return w ?? null;
}
/** ¿El texto menciona la palabra como nombre propio (con mayúscula inicial, o en mayúsculas)? */
function mencionaNombre(texto: string, palabra: string): boolean {
  const p = escRe(palabra);
  return new RegExp(`(^|[^A-Za-z0-9])(${p.charAt(0).toUpperCase()}${p.slice(1).toLowerCase()}|${p.toUpperCase()}|${p})([^A-Za-z0-9]|$)`).test(texto);
}
const mencionaCualquierCaso = (texto: string, palabra: string) => new RegExp(`(^|[^a-z0-9])${escRe(palabra.toLowerCase())}([^a-z0-9]|$)`).test(texto.toLowerCase());

type InteresR = {
  id: string; nombre: string; etapa: string; monto_usd: number | null; monto_aterrizado_usd: number | null; fecha_aterrizaje: string | null;
  pipe_registro: string; reconocimiento: string | null; pde_desde: string | null;
};
/** Días tras los cuales un pre-aprobado que no ha salido publicado se señala (más de una edición del PDE). */
const DIAS_PDE_EN_ESPERA = 120;
type NoticeR = { id: string; numero: string; fecha: string | null; direccion: string; remitente: string | null; asunto: string | null; resumen: string | null; notice_interests: { interest_id: string }[] };

export async function detectarRevisiones(sb: SupabaseClient, opts: { interestId?: string } = {}): Promise<Revision[]> {
  const { data: ints } = await sb.from("interests").select("id, nombre, etapa, monto_usd, monto_aterrizado_usd, fecha_aterrizaje, pipe_registro, reconocimiento, pde_desde");
  const intereses = (ints ?? []) as InteresR[];
  const porId = new Map(intereses.map((i) => [i.id, i]));

  let qn = sb.from("notices").select("id, numero, fecha, direccion, remitente, asunto, resumen, notice_interests!inner(interest_id)");
  if (opts.interestId) qn = qn.eq("notice_interests.interest_id", opts.interestId);
  const { data: ns } = await qn.limit(5000);
  let notices = (ns ?? []) as unknown as NoticeR[];
  if (opts.interestId) {
    // con el filtro, notice_interests solo trae el vínculo con este interés; para saber los demás, se consultan
    const ids = notices.map((n) => n.id);
    const { data: todos } = ids.length ? await sb.from("notice_interests").select("notice_id, interest_id").in("notice_id", ids) : { data: [] };
    const m = new Map<string, { interest_id: string }[]>();
    for (const r of todos ?? []) (m.get(r.notice_id) ?? m.set(r.notice_id, []).get(r.notice_id)!).push({ interest_id: r.interest_id });
    notices = notices.map((n) => ({ ...n, notice_interests: m.get(n.id) ?? n.notice_interests }));
  }

  const out: Revision[] = [];
  const add = (r: Omit<Revision, "interesNombre" | "noticeNumero" | "origen"> & { noticeNumero?: string | null }) =>
    out.push({ origen: "regla", interesNombre: r.interestId ? porId.get(r.interestId)?.nombre ?? null : null, noticeNumero: r.noticeNumero ?? null, ...r });

  // 1) La comunicación nombra a OTRA empresa del CRM y no a la suya
  const claves = intereses.map((i) => ({ i, k: palabraClave(i.nombre) })).filter((x): x is { i: InteresR; k: string } => !!x.k && x.k.length >= 5);
  for (const n of notices) {
    if (!["entrante", "terceros"].includes(n.direccion) || !n.resumen) continue;
    const ligados = n.notice_interests.map((x) => x.interest_id);
    if (ligados.length >= 3) continue; // notices que tratan de varias empresas a la vez
    const texto = sinAcentos(`${n.asunto ?? ""} ${n.resumen}`);
    for (const iid of ligados) {
      if (opts.interestId && iid !== opts.interestId) continue;
      const propio = porId.get(iid);
      if (!propio) continue;
      const kp = palabraClave(propio.nombre);
      if (kp && mencionaCualquierCaso(texto, kp)) continue; // sí menciona a su empresa
      const otra = claves.find(({ i, k }) => i.id !== iid && !ligados.includes(i.id) && k.toLowerCase() !== kp?.toLowerCase() && mencionaNombre(texto, k));
      if (otra)
        add({
          clave: `otra_empresa|${n.id}|${iid}`,
          tipo: "otra_empresa",
          titulo: `${n.numero} está en «${propio.nombre}», pero habla de «${otra.i.nombre}»`,
          detalle: n.resumen.slice(0, 280),
          interestId: iid,
          noticeId: n.id,
          noticeNumero: n.numero,
          sugerencia: { interestId: otra.i.id, nombre: otra.i.nombre },
        });
    }
  }

  // 2) La misma comunicación registrada dos veces
  const grupos = new Map<string, NoticeR[]>();
  for (const n of notices) {
    if (esEtiquetaGenerica(n.numero)) continue;
    const k = `${n.numero.replace(/\s/g, "").toUpperCase()}|${n.fecha ?? ""}`;
    (grupos.get(k) ?? grupos.set(k, []).get(k)!).push(n);
  }
  for (const [k, xs] of grupos)
    if (xs.length > 1) {
      const iid = opts.interestId ?? xs[0].notice_interests[0]?.interest_id ?? null;
      add({
        clave: `notice_duplicado|${k}`,
        tipo: "notice_duplicado",
        titulo: `${xs[0].numero} aparece ${xs.length} veces`,
        detalle: `Hay ${xs.length} registros con el mismo número y fecha. Conviene dejar solo uno (edítalos o desliga los repetidos).`,
        interestId: iid,
        noticeId: xs[1].id,
        noticeNumero: xs[0].numero,
        sugerencia: null,
      });
    }

  // 3) «Recibido» con la JDE como remitente
  for (const n of notices)
    if (n.direccion === "entrante" && /^\s*JDE\b/i.test(n.remitente ?? ""))
      add({
        clave: `remitente_jde|${n.id}`,
        tipo: "remitente_jde",
        titulo: `${n.numero}: lo envió la JDE, pero está marcado como recibido`,
        detalle: "Edítalo y cambia la dirección a «Enviado por la JDE».",
        interestId: opts.interestId ?? n.notice_interests[0]?.interest_id ?? null,
        noticeId: n.id,
        noticeNumero: n.numero,
        sugerencia: null,
      });

  // 4) Fechas en el futuro
  const manana = sumarDias(hoyISO(), 1);
  for (const n of notices)
    if (n.fecha && n.fecha > manana)
      add({
        clave: `fecha_futura|${n.id}`,
        tipo: "fecha_futura",
        titulo: `${n.numero} tiene fecha ${n.fecha}`,
        detalle: "La fecha de la comunicación está en el futuro; probablemente se capturó mal.",
        interestId: opts.interestId ?? n.notice_interests[0]?.interest_id ?? null,
        noticeId: n.id,
        noticeNumero: n.numero,
        sugerencia: null,
      });

  // 5) Inversiones aterrizadas incompletas
  for (const i of intereses) {
    if (opts.interestId && i.id !== opts.interestId) continue;
    if (i.etapa !== "aterrizado") continue;
    if (!i.monto_aterrizado_usd && !i.monto_usd)
      add({ clave: `aterrizada_sin_monto|${i.id}`, tipo: "aterrizada_sin_monto", titulo: `«${i.nombre}» aterrizó, pero no tiene monto`, detalle: "Sin monto no suma en el tablero. Si no se conoce, márcalo como «Está bien».", interestId: i.id, noticeId: null, sugerencia: null });
    if (!i.fecha_aterrizaje)
      add({ clave: `aterrizada_sin_fecha|${i.id}`, tipo: "aterrizada_sin_fecha", titulo: `«${i.nombre}» aterrizó, pero no tiene fecha de aterrizaje`, detalle: "Registra la fecha en «Datos del interés» para que cuente en el periodo correcto.", interestId: i.id, noticeId: null, sugerencia: null });
  }

  // 5b) Pre-aprobados para el PDE que llevan más de una edición sin publicarse
  const limitePDE = sumarDias(hoyISO(), -DIAS_PDE_EN_ESPERA);
  for (const i of intereses) {
    if (opts.interestId && i.id !== opts.interestId) continue;
    const enEspera = i.pipe_registro === "preaprobado" || (i.etapa === "aterrizado" && i.reconocimiento === "preaprobado");
    if (!enEspera || !i.pde_desde || i.pde_desde.slice(0, 10) > limitePDE) continue;
    const dias = Math.round((Date.parse(hoyISO()) - Date.parse(i.pde_desde.slice(0, 10))) / 86400000);
    add({
      clave: `pde_en_espera|${i.id}|${i.pde_desde.slice(0, 10)}`,
      tipo: "pde_en_espera",
      titulo: `«${i.nombre}» se pre-aprobó para el PDE hace ${dias} días y no ha salido publicado`,
      detalle: "Revisa con quien registra en el PDE si se envió. En el «Corte del PDE» puedes marcarlo como publicado o como rechazado (con motivo).",
      interestId: i.id,
      noticeId: null,
      sugerencia: null,
    });
  }

  // 6) Posibles intereses duplicados (mismas dos primeras palabras significativas)
  const firma = (s: string) =>
    (sinAcentos(s.split(/[/(]/)[0]).toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length >= 3 && !COMUNES.has(w)).slice(0, 2).join(" ");
  const porFirma = new Map<string, InteresR[]>();
  for (const i of intereses) {
    const f = firma(i.nombre);
    if (f.length >= 4) (porFirma.get(f) ?? porFirma.set(f, []).get(f)!).push(i);
  }
  for (const xs of porFirma.values())
    if (xs.length > 1)
      for (const i of xs) {
        if (opts.interestId && i.id !== opts.interestId) continue;
        if (!opts.interestId && i !== xs[0]) continue;
        const otro = xs.find((x) => x.id !== i.id)!;
        const par = [i.id, otro.id].sort().join("|");
        add({
          clave: `posible_duplicado|${par}`,
          tipo: "posible_duplicado",
          titulo: `«${i.nombre}» y «${otro.nombre}» podrían ser el mismo interés`,
          detalle: "Si son el mismo proyecto, usa «Consolidar con…» en la ficha. Si son proyectos distintos, márcalo como «Está bien».",
          interestId: i.id,
          noticeId: null,
          sugerencia: { interestId: otro.id, nombre: otro.nombre },
        });
      }

  // Hallazgos de la auditoría con IA (pendientes) y descartes
  let qr = sb.from("revisiones").select("clave, tipo, origen, estado, interest_id, notice_id, titulo, detalle, sugerencia, notices(numero), interests(nombre)");
  if (opts.interestId) qr = qr.eq("interest_id", opts.interestId);
  const { data: guardadas } = await qr;
  const cerradas = new Set((guardadas ?? []).filter((r) => r.estado !== "pendiente").map((r) => r.clave as string));
  const ia = ((guardadas ?? []) as unknown as {
    clave: string; tipo: string; origen: string; estado: string; interest_id: string | null; notice_id: string | null; titulo: string; detalle: string | null;
    sugerencia: Revision["sugerencia"]; notices: { numero: string } | null; interests: { nombre: string } | null;
  }[])
    .filter((r) => r.origen === "ia" && r.estado === "pendiente")
    .map<Revision>((r) => ({
      clave: r.clave, tipo: "ia", origen: "ia", titulo: r.titulo, detalle: r.detalle ?? "", interestId: r.interest_id, interesNombre: r.interests?.nombre ?? null,
      noticeId: r.notice_id, noticeNumero: r.notices?.numero ?? null, sugerencia: r.sugerencia,
    }));
  return [...out.filter((r) => !cerradas.has(r.clave)), ...ia];
}
