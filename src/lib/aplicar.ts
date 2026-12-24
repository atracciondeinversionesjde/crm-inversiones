import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hoyISO } from "./formato";
import { esEtiquetaGenerica, ETAPA_ORDEN, type Estatus, type Etapa } from "./tipos";

export type NoticeAplicar = {
  incluir: boolean;
  existenteId?: string | null;
  numero: string;
  fecha: string | null;
  canal: string;
  direccion: string;
  remitente: string | null;
  destinatarios: string | null;
  cc?: string | null;
  asunto: string | null;
  resumen: string;
  refs: string[];
  sin_accion?: boolean;
  hito?: string | null;
  /** número del notice de la JDE o actor de la gestión que originó esta comunicación */
  origen_gestion?: string | null;
};

export type ArchivoAplicar = { path: string; nombre: string; tipo: string; tamano?: number | null };

export type DatosAplicar = {
  nombre?: string | null;
  pais?: string | null;
  sector?: string | null;
  tipo_inversionista?: string | null;
  tipos_inversion?: string[];
  monto_usd?: number | null;
  empleos?: number | null;
  estados_destino?: string[];
  descripcion_corta?: string | null;
  necesidades?: string | null;
  plan_mexico?: boolean | null;
  rme?: string | null;
  proxima_fecha?: string | null;
  proxima_fecha_motivo?: string | null;
};

export type Aplicacion = {
  destino: { modo: "existente"; interestId: string } | { modo: "nuevo"; ref_inicial: string };
  datos: DatosAplicar;
  actualizarDatos: boolean;
  notices: NoticeAplicar[];
  etapa: { etapa: Etapa; estatus: Estatus; motivo: string } | null;
  tareas: string[];
  gestiones: { actor: string; descripcion: string; estatus: string }[];
  archivos: ArchivoAplicar[];
  anexosDe?: number | null; // índice en `notices` al que se ligan los archivos
  personas?: { nombre: string; organizacion: string | null; cargo: string | null; correo: string | null; telefono: string | null }[];
  origen: "texto" | "pdf" | "imagen" | "correo";
  /** Estado en el PDE que se marca al aplicar (p. ej. el correo dice «aprobado para PDE») */
  pde?: { estado: "preaprobado" | "rechazado"; motivo?: string | null } | null;
  inboxId?: string | null;
};

export type Opciones = {
  memberId: string | null;
  /** true cuando lo hace el sistema (correo reenviado) con la llave de servicio */
  sistema: boolean;
  /** solo_vacios: no sobrescribe datos que ya tenían valor */
  modoDatos: "sobrescribir" | "solo_vacios";
  /** true: la etapa solo puede avanzar y nunca se marca Dormido o Descartado */
  soloAvanzar: boolean;
};

export type Resumen = {
  interestId: string;
  nombre: string;
  creado: boolean;
  noticesNuevos: string[];
  noticesYaExistian: string[];
  anexos: number;
  camposActualizados: string[];
  etapa: { de: Etapa; a: Etapa } | null;
  etapaSugerida: Etapa | null; // sugerencia que no se aplicó sola (p. ej. "aterrizado")
  reactivado: boolean;
  personas: number;
  tareas: number;
  gestiones: number;
  hitos: number;
  gestionesConResultado: number;
  pde?: string | null;
};

const vacio = (v: unknown) => v == null || v === "" || (Array.isArray(v) && v.length === 0);
const norm = (s: string) =>
  s
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[\s‑–]/g, "");

export class ErrorAplicar extends Error {}

export async function aplicarAlCRM(sb: SupabaseClient, a: Aplicacion, o: Opciones): Promise<Resumen> {
  // RME por nombre
  let rmeId: string | null = null;
  if (a.datos.rme) {
    const { data } = await sb.from("actors").select("id").ilike("nombre", a.datos.rme.trim()).maybeSingle();
    rmeId = data?.id ?? null;
  }

  const propuestos: Record<string, unknown> = {
    nombre: a.datos.nombre,
    pais: a.datos.pais,
    sector: a.datos.sector,
    tipo_inversionista: a.datos.tipo_inversionista,
    tipos_inversion: a.datos.tipos_inversion,
    monto_usd: a.datos.monto_usd,
    empleos: a.datos.empleos,
    estados_destino: a.datos.estados_destino,
    descripcion_corta: a.datos.descripcion_corta,
    necesidades: a.datos.necesidades,
    plan_mexico: a.datos.plan_mexico ?? undefined,
    proxima_fecha: a.datos.proxima_fecha && a.datos.proxima_fecha >= hoyISO() ? a.datos.proxima_fecha : null,
    proxima_fecha_motivo: a.datos.proxima_fecha && a.datos.proxima_fecha >= hoyISO() ? a.datos.proxima_fecha_motivo : null,
    rme_id: rmeId,
  };
  const limpios = Object.fromEntries(Object.entries(propuestos).filter(([, v]) => !vacio(v) && v !== undefined));

  // ---------------- 1) Interés destino
  let interestId: string;
  let creado = false;
  let actual: Record<string, unknown> | null = null;
  const fechas = a.notices.filter((n) => n.incluir && n.fecha).map((n) => n.fecha!).sort();

  if (a.destino.modo === "nuevo") {
    const ref = a.destino.ref_inicial.trim();
    if (!ref) throw new ErrorAplicar("Indica la referencia del notice inicial.");
    const { data: ya } = await sb.from("interests").select("*").eq("ref_inicial", ref).maybeSingle();
    if (ya) {
      if (!o.sistema) throw new ErrorAplicar(`Ya existe un interés con la referencia ${ref}.`);
      interestId = ya.id;
      actual = ya;
    } else {
      const { data, error } = await sb
        .from("interests")
        .insert({
          ref_inicial: ref,
          fecha_inicio: fechas[0] ?? hoyISO(),
          responsable_id: o.memberId,
          updated_by: o.memberId,
          ...limpios,
          nombre: (a.datos.nombre ?? "").trim() || ref,
        })
        .select("id")
        .single();
      if (error) throw new ErrorAplicar(error.message);
      interestId = data.id;
      creado = true;
    }
  } else {
    interestId = a.destino.interestId;
    const { data } = await sb.from("interests").select("*").eq("id", interestId).single();
    actual = data;
  }

  // ---------------- 2) Datos
  const camposActualizados: string[] = [];
  if (!creado && actual && a.actualizarDatos) {
    const cambios: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(limpios)) {
      if (k === "nombre") continue; // el nombre no se cambia automáticamente
      const previo = actual[k];
      const esFecha = k === "proxima_fecha" || k === "proxima_fecha_motivo";
      if (o.modoDatos === "sobrescribir" || vacio(previo) || (esFecha && (vacio(actual.proxima_fecha) || String(actual.proxima_fecha) < hoyISO()))) {
        if (JSON.stringify(previo) !== JSON.stringify(v)) cambios[k] = v;
      }
    }
    if (Object.keys(cambios).length) {
      const { error } = await sb.from("interests").update({ ...cambios, updated_by: o.memberId }).eq("id", interestId);
      if (error) throw new ErrorAplicar(error.message);
      camposActualizados.push(...Object.keys(cambios));
    }
  }

  // ---------------- 3) Notices (sin duplicar)
  const idsPorIndice: (string | null)[] = [];
  const noticesNuevos: string[] = [];
  const noticesYaExistian: string[] = [];
  let huboEntranteNuevo = false;
  let hitos = 0;
  for (const n of a.notices) {
    if (!n.incluir) {
      idsPorIndice.push(null);
      continue;
    }
    let noticeId = n.existenteId ?? null;
    if (!noticeId) {
      // ¿ya está registrado con el mismo número (y fecha, si se conoce)?
      const digitos = (n.numero.match(/\d{3,}/g) ?? []).sort((x, y) => y.length - x.length)[0];
      const patron = digitos ? `%${digitos}%` : n.numero.trim().replace(/[%_]/g, "\\$&");
      const { data: cands } = await sb.from("notices").select("id, numero, fecha").ilike("numero", patron).limit(50);
      let iguales = (cands ?? []).filter((c) => norm(c.numero) === norm(n.numero) && (!n.fecha || !c.fecha || c.fecha === n.fecha));
      if (iguales.length && esEtiquetaGenerica(n.numero)) {
        // «Nota interna 21-12-2026» puede existir en varios intereses: solo es la misma si ya está en este interés
        const { data: propios } = await sb.from("notice_interests").select("notice_id").eq("interest_id", interestId).in("notice_id", iguales.map((c) => c.id));
        const ids = new Set((propios ?? []).map((x) => x.notice_id as string));
        iguales = iguales.filter((c) => ids.has(c.id));
      }
      const hit = iguales[0];
      if (hit) noticeId = hit.id;
    }
    if (noticeId) {
      noticesYaExistian.push(n.numero);
    } else {
      const { data, error } = await sb
        .from("notices")
        .insert({
          numero: n.numero.trim(),
          fecha: n.fecha || null,
          canal: n.canal,
          direccion: n.direccion,
          remitente: n.remitente,
          destinatarios: n.destinatarios,
          cc: n.cc ?? null,
          asunto: n.asunto,
          resumen: n.resumen,
          refs: n.refs,
          sin_accion: n.direccion === "entrante" && !!n.sin_accion,
          hito: n.hito || null,
          origen: a.origen,
          created_by: o.memberId,
        })
        .select("id")
        .single();
      if (error) throw new ErrorAplicar(error.message);
      noticeId = data.id as string;
      noticesNuevos.push(n.numero);
      if (n.direccion === "entrante" || n.direccion === "terceros") huboEntranteNuevo = true;
      if (n.hito) hitos++;
    }
    idsPorIndice.push(noticeId);
    await sb.from("notice_interests").upsert({ notice_id: noticeId, interest_id: interestId }, { onConflict: "notice_id,interest_id", ignoreDuplicates: true });
  }

  // ---------------- 4) Anexos (documentos ligados al notice y al interés)
  let anexos = 0;
  if (a.archivos.length) {
    const destinoIdx =
      a.anexosDe != null && idsPorIndice[a.anexosDe] ? a.anexosDe : idsPorIndice.findLastIndex((x) => x != null);
    const noticeAnexos = destinoIdx >= 0 ? idsPorIndice[destinoIdx] : null;
    const { data: previos } = await sb.from("documentos").select("path").eq("interest_id", interestId).not("path", "is", null);
    const ya = new Set((previos ?? []).map((p) => p.path));
    const filas = a.archivos
      .filter((f) => !ya.has(f.path))
      .map((f) => ({
        interest_id: interestId,
        notice_id: noticeAnexos,
        categoria: /^correo-original\.eml$/i.test(f.nombre) ? "correo" : /ficha/i.test(f.nombre) ? "ficha" : "anexo",
        nombre: f.nombre,
        path: f.path,
        tipo: f.tipo,
        tamano: f.tamano ?? null,
        created_by: o.memberId,
      }));
    if (filas.length) {
      const { error } = await sb.from("documentos").insert(filas);
      if (error) throw new ErrorAplicar(error.message);
      anexos = filas.length;
    }
  }

  // ---------------- 5) Etapa y estatus
  let etapa: Resumen["etapa"] = null;
  let reactivado = false;
  const etapaActual = (actual?.etapa as Etapa | undefined) ?? (creado ? "identificado" : undefined);
  let etapaSugerida: Etapa | null = null;
  const estatusActual = (actual?.estatus as Estatus | undefined) ?? "activo";
  let nuevaEtapa: Etapa | null = null;
  let nuevoEstatus: Estatus | null = null;
  if (a.etapa) {
    if (o.soloAvanzar) {
      if (etapaActual && ETAPA_ORDEN[a.etapa.etapa] > ETAPA_ORDEN[etapaActual]) {
        // "Aterrizada" nunca se marca sola: afecta el monto aterrizado y lo confirma una persona
        if (a.etapa.etapa === "aterrizado") etapaSugerida = "aterrizado";
        else nuevaEtapa = a.etapa.etapa;
      }
    } else {
      nuevaEtapa = a.etapa.etapa;
      nuevoEstatus = a.etapa.estatus;
    }
  }
  if (o.soloAvanzar && estatusActual === "dormido" && huboEntranteNuevo) {
    nuevoEstatus = "activo";
    reactivado = true;
  }
  if ((nuevaEtapa && nuevaEtapa !== etapaActual) || (nuevoEstatus && nuevoEstatus !== estatusActual)) {
    const motivo = reactivado && !nuevaEtapa ? "Reactivado: llegó un notice nuevo" : a.etapa?.motivo ?? "Actualización por correo";
    const { error } = o.sistema
      ? await sb.rpc("cambiar_etapa_sistema", { p_interest: interestId, p_etapa: nuevaEtapa, p_estatus: nuevoEstatus, p_motivo: motivo, p_member: o.memberId })
      : await sb.rpc("cambiar_etapa", { p_interest: interestId, p_etapa: nuevaEtapa, p_estatus: nuevoEstatus, p_motivo: motivo });
    if (error) throw new ErrorAplicar(error.message);
    if (nuevaEtapa && etapaActual && nuevaEtapa !== etapaActual) etapa = { de: etapaActual, a: nuevaEtapa };
  }

  // ---------------- 6) Tareas y gestiones (sin duplicar)
  let tareas = 0;
  if (a.tareas.length) {
    const { data: pend } = await sb.from("tasks").select("titulo").eq("interest_id", interestId).eq("estatus", "pendiente");
    const ya = new Set((pend ?? []).map((t) => t.titulo.trim().toLowerCase()));
    const nuevas = [...new Set(a.tareas.map((t) => t.trim()).filter((t) => t && !ya.has(t.toLowerCase())))];
    if (nuevas.length) {
      await sb.from("tasks").insert(nuevas.map((t) => ({ interest_id: interestId, titulo: t, origen: "sugerida", responsable_id: o.memberId, created_by: o.memberId })));
      tareas = nuevas.length;
    }
  }
  let gestiones = 0;
  if (a.gestiones.length) {
    const { data: prev } = await sb.from("gestiones").select("actor, descripcion").eq("interest_id", interestId);
    const ya = new Set((prev ?? []).map((g) => `${g.actor}|${g.descripcion ?? ""}`.toLowerCase()));
    const primerNotice = idsPorIndice.find((x) => x != null) ?? null;
    const nuevas = a.gestiones.filter((g) => !ya.has(`${g.actor}|${g.descripcion}`.toLowerCase()));
    if (nuevas.length) {
      await sb.from("gestiones").insert(
        nuevas.map((g) => ({
          interest_id: interestId,
          actor: g.actor,
          descripcion: g.descripcion,
          estatus: g.estatus,
          fecha_envio: fechas[fechas.length - 1] ?? hoyISO(),
          notice_salida_id: primerNotice,
        })),
      );
      gestiones = nuevas.length;
    }
  }

  // ---------------- 6b) Resultados de gestiones: liga cada comunicación nueva con la gestión que la originó
  const gestionesConResultado = await ligarResultados(
    sb,
    interestId,
    a.notices.map((n, k) => ({ n, id: idsPorIndice[k] })).filter((x): x is { n: NoticeAplicar; id: string } => !!x.id && noticesNuevos.includes(x.n.numero)),
    o.memberId,
  );

  // ---------------- 7) Personas clave del interés (sin duplicar)
  let personas = 0;
  if (a.personas?.length) {
    const { data: prev } = await sb.from("personas").select("nombre").eq("interest_id", interestId);
    const ya = new Set((prev ?? []).map((p) => p.nombre.trim().toLowerCase()));
    const fuente = idsPorIndice.findLast((x) => x != null) ?? null;
    const nuevas = a.personas.filter((p) => p.nombre.trim() && !ya.has(p.nombre.trim().toLowerCase()));
    const unicas = [...new Map(nuevas.map((p) => [p.nombre.trim().toLowerCase(), p])).values()];
    if (unicas.length) {
      await sb.from("personas").insert(unicas.map((p) => ({ interest_id: interestId, ...p, nombre: p.nombre.trim(), fuente_notice_id: fuente })));
      personas = unicas.length;
    }
  }

  // ---------------- 8) Estado en el PDE (pre-aprobación o rechazo indicados por el equipo)
  let pde: string | null = null;
  if (a.pde) pde = await marcarPDE(sb, interestId, a.pde, { memberId: o.memberId, sistema: o.sistema, inboxId: a.inboxId ?? null });

  const { data: fin } = await sb.from("interests").select("nombre").eq("id", interestId).single();
  return {
    interestId,
    nombre: fin?.nombre ?? "",
    creado,
    noticesNuevos,
    noticesYaExistian,
    anexos,
    camposActualizados,
    etapa,
    etapaSugerida,
    reactivado,
    personas,
    tareas,
    gestiones,
    hitos,
    gestionesConResultado,
    pde,
  };
}

/**
 * Marca el estado en el PDE. Si el interés ya aterrizó, aplica a la inversión aterrizada; si no, al interés.
 * Nunca baja algo ya registrado a pre-aprobado. Devuelve la descripción del cambio (o null si no cambió nada).
 */
export async function marcarPDE(
  sb: SupabaseClient,
  interestId: string,
  pde: NonNullable<Aplicacion["pde"]>,
  o: { memberId: string | null; sistema: boolean; inboxId: string | null },
): Promise<string | null> {
  const { data: i } = await sb.from("interests").select("etapa, pipe_registro, reconocimiento").eq("id", interestId).single();
  if (!i) return null;
  const aterrizada = i.etapa === "aterrizado";
  const via = aterrizada ? "aterrizada" : "interes";
  const actual = (aterrizada ? i.reconocimiento : i.pipe_registro) as string | null;
  const registrado = actual === "aprobado" || actual === "registrado_pde" || actual === "carta"; // con carta = registrada en el PDE
  if (actual === pde.estado || (pde.estado === "preaprobado" && registrado)) return null;
  const motivo = pde.motivo ?? (pde.estado === "preaprobado" ? "Aprobado por el equipo para el PDE (correo)" : null);
  const { error } = await sb.rpc("cambiar_pde", {
    p_interest: interestId,
    p_via: via,
    p_estado: pde.estado,
    p_motivo: motivo,
    p_inbox: o.inboxId,
    ...(o.sistema ? { p_member: o.memberId } : {}),
  });
  if (error) throw new ErrorAplicar(error.message);
  const que = aterrizada ? "inversión aterrizada" : "interés";
  return pde.estado === "preaprobado" ? `Pre-aprobado para el PDE (${que})` : `Rechazado en el PDE (${que})`;
}

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/**
 * Liga comunicaciones (recibidas o entre terceros) con la gestión de la JDE que las originó.
 * 1) Si citan el notice de salida de la gestión (en "Ref." o en origen_gestion), esa gestión.
 * 2) Si no, la gestión más reciente, anterior a la comunicación, del actor indicado en origen_gestion.
 * Al ligar, un trigger de la base pasa la gestión a "respondida".
 */
export async function ligarResultados(
  sb: SupabaseClient,
  interestId: string,
  items: { n: NoticeAplicar; id: string }[],
  memberId: string | null,
): Promise<number> {
  const candidatos = items.filter(({ n }) => (n.direccion === "entrante" || n.direccion === "terceros") && (n.origen_gestion || n.refs?.length));
  if (!candidatos.length) return 0;
  const { data: ges } = await sb
    .from("gestiones")
    .select("id, actor, estatus, fecha_envio, notice_salida_id, notices:notice_salida_id(numero)")
    .eq("interest_id", interestId);
  const lista = ((ges ?? []) as unknown as { id: string; actor: string; estatus: string; fecha_envio: string | null; notice_salida_id: string | null; notices: { numero: string } | null }[]);
  if (!lista.length) return 0;
  const filas: { gestion_id: string; notice_id: string; created_by: string | null }[] = [];
  for (const { n, id } of candidatos) {
    const citas = [...(n.refs ?? []), n.origen_gestion ?? ""].map(norm).filter(Boolean);
    const previas = lista.filter((g) => g.notice_salida_id !== id && (!n.fecha || !g.fecha_envio || g.fecha_envio <= n.fecha));
    let elegidas = previas.filter((g) => g.notices?.numero && citas.some((c) => c === norm(g.notices!.numero)));
    if (!elegidas.length && n.origen_gestion) {
      const actor = sinAcentos(n.origen_gestion);
      const delActor = previas
        .filter((g) => {
          const a = sinAcentos(g.actor);
          return a.length > 2 && (actor.includes(a) || a.includes(actor));
        })
        .sort((x, y) => Number(["respondida", "atendida"].includes(x.estatus)) - Number(["respondida", "atendida"].includes(y.estatus)) || (y.fecha_envio ?? "").localeCompare(x.fecha_envio ?? ""));
      if (delActor[0]) elegidas = [delActor[0]];
    }
    for (const g of elegidas) filas.push({ gestion_id: g.id, notice_id: id, created_by: memberId });
  }
  if (!filas.length) return 0;
  const { error } = await sb.from("gestion_resultados").upsert(filas, { onConflict: "gestion_id,notice_id", ignoreDuplicates: true });
  if (error) console.warn("No se pudieron ligar resultados de gestiones", error.message);
  return new Set(filas.map((f) => f.gestion_id)).size;
}
