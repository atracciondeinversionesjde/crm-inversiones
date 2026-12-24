import "server-only";
import { detectarPDE } from "./pde";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Anthropic from "@anthropic-ai/sdk";
import { hoyISO } from "./formato";
import { EsquemaExtraccion, estructurado, normalizarExtraccion, sistemaExtraccion, type Extraccion } from "./ia";
import { esEtiquetaGenerica } from "./tipos";

export type Candidato = { id: string; ref_inicial: string; nombre: string; razon: string; fuerza: number };

const norm = (s: string) =>
  s
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, "")
    .replace(/[‑–]/g, "-");

/** Catálogo compacto de intereses para que Claude decida a cuál pertenece una captura. */
export async function catalogoParaIA(supabase: SupabaseClient): Promise<string> {
  const [{ data: ints }, { data: rel }] = await Promise.all([
    supabase.from("interest_summary").select("id, ref_inicial, nombre, rme_nombre, pais, estatus").order("ref_inicial"),
    supabase.from("notice_interests").select("interest_id, notices(numero)"),
  ]);
  const nums = new Map<string, string[]>();
  for (const r of (rel ?? []) as unknown as { interest_id: string; notices: { numero: string } | null }[]) {
    if (!r.notices) continue;
    const l = nums.get(r.interest_id) ?? [];
    if (!/^(mensaje|correo|comentario|videollamada|llamada)/i.test(r.notices.numero)) l.push(r.notices.numero);
    nums.set(r.interest_id, l);
  }
  return (ints ?? [])
    .map((i) => `${i.ref_inicial} | ${i.nombre} | ${i.rme_nombre ?? "—"} | ${i.pais ?? "—"} | ${(nums.get(i.id) ?? []).slice(0, 12).join(", ")}${i.estatus !== "activo" ? ` | (${i.estatus})` : ""}`)
    .join("\n");
}

/**
 * Coincidencias deterministas: referencias citadas que ya existen en la bitácora,
 * la propuesta de Claude y similitud de nombre. También detecta notices ya registrados.
 */
export async function buscarCandidatos(supabase: SupabaseClient, ext: Extraccion, interestIdIndicado: string | null) {
  const cand = new Map<string, Candidato>();
  const add = (c: Omit<Candidato, "fuerza">, fuerza: number) => {
    const prev = cand.get(c.id);
    if (!prev) cand.set(c.id, { ...c, fuerza });
    else {
      prev.fuerza += fuerza;
      if (!prev.razon.includes(c.razon)) prev.razon += ` · ${c.razon}`;
    }
  };

  const { data: todos } = await supabase.from("notices").select("id, numero, fecha, notice_interests(interest_id, interests(id, ref_inicial, nombre))");
  const porNumero = new Map<string, typeof todos>();
  for (const n of todos ?? []) {
    const k = norm(n.numero);
    porNumero.set(k, [...(porNumero.get(k) ?? []), n]);
  }

  // 1) referencias citadas
  const refs = new Set<string>();
  for (const n of ext.notices) for (const r of n.refs) refs.add(norm(r));
  for (const r of refs) {
    for (const n of porNumero.get(r) ?? []) {
      const ligados = ((n.notice_interests ?? []) as unknown as { interests: { id: string; ref_inicial: string; nombre: string } }[]).filter((x) => x.interests);
      // una referencia compartida por varios intereses pesa menos
      for (const ni of ligados) add({ id: ni.interests.id, ref_inicial: ni.interests.ref_inicial, nombre: ni.interests.nombre, razon: `cita ${n.numero}` }, 10 / ligados.length);
    }
  }

  // 2) notices ya registrados (mismo número)
  const existentes: { numero: string; noticeId: string; intereses: string[] }[] = [];
  for (const n of ext.notices) {
    const hit = (porNumero.get(norm(n.numero)) ?? []).find((x) => !n.fecha || !x.fecha || x.fecha === n.fecha);
    if (hit && !esEtiquetaGenerica(n.numero)) {
      const ints = ((hit.notice_interests ?? []) as unknown as { interests: { id: string; ref_inicial: string; nombre: string } }[]).filter((x) => x.interests);
      existentes.push({ numero: hit.numero, noticeId: hit.id, intereses: ints.map((x) => x.interests.id) });
      for (const x of ints) add({ id: x.interests.id, ref_inicial: x.interests.ref_inicial, nombre: x.interests.nombre, razon: `${hit.numero} ya está registrado` }, 12 / ints.length);
    }
  }

  // 3) propuesta de Claude
  if (ext.coincidencia.ref_inicial) {
    const { data } = await supabase.from("interests").select("id, ref_inicial, nombre").eq("ref_inicial", ext.coincidencia.ref_inicial).maybeSingle();
    if (data) add({ ...data, razon: `IA (${ext.coincidencia.confianza}): ${ext.coincidencia.razon}` }, ext.coincidencia.confianza === "alta" ? 8 : 4);
  }

  // 4) nombre parecido
  const nombres = [ext.interes.nombre, ...ext.notices.flatMap((n) => n.empresas)].filter(Boolean) as string[];
  for (const nombre of [...new Set(nombres)].slice(0, 5)) {
    const corto = nombre.split(/[\s(/,]+/).filter((w) => w.length > 2).slice(0, 2).join(" ");
    if (corto.length < 3) continue;
    const { data } = await supabase.from("interests").select("id, ref_inicial, nombre").ilike("nombre", `%${corto}%`).limit(3);
    for (const d of data ?? []) add({ ...d, razon: `nombre parecido a «${nombre}»` }, 3);
  }

  // 5) indicado por la persona
  if (interestIdIndicado) {
    const { data } = await supabase.from("interests").select("id, ref_inicial, nombre").eq("id", interestIdIndicado).maybeSingle();
    if (data) add({ ...data, razon: "indicado al capturar" }, 20);
  }

  return { candidatos: [...cand.values()].sort((a, b) => b.fuerza - a.fuerza).slice(0, 6), existentes };
}

export type ArchivoCaptura = { path: string; nombre: string; tipo: string; tamano?: number | null; paraIA?: boolean };
const LIMITE_PDF = 24 * 1024 * 1024; // la API acepta hasta 32 MB por solicitud
const LIMITE_IMG = 5 * 1024 * 1024;
const IMG = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;

/** Lee el material capturado con Claude, busca coincidencias y lo deja en la bandeja para revisión. */
export async function procesarCaptura(
  supabase: SupabaseClient,
  opts: { texto?: string | null; archivos: ArchivoCaptura[]; interestId?: string | null; origen: "texto" | "pdf" | "imagen" | "correo"; createdBy?: string | null; remitente?: string | null },
) {
  const contenido: Anthropic.Beta.BetaContentBlockParam[] = [];
  const omitidos: string[] = [];
  let bytesPdf = 0;
  for (const a of opts.archivos) {
    if (a.paraIA === false) continue;
    const legible = a.tipo === "application/pdf" || (IMG as readonly string[]).includes(a.tipo) || a.tipo.startsWith("text/") || /\.(txt|csv)$/i.test(a.nombre);
    if (!legible) continue; // Word, Excel… se guardan como anexo pero no se leen
    const { data, error } = await supabase.storage.from("adjuntos").download(a.path);
    if (error || !data) throw new Error(`No se pudo leer el archivo ${a.nombre}`);
    const buf = Buffer.from(await data.arrayBuffer());
    if (a.tipo === "application/pdf" && bytesPdf + buf.length > LIMITE_PDF) { omitidos.push(a.nombre); continue; }
    if ((IMG as readonly string[]).includes(a.tipo) && buf.length > LIMITE_IMG) { omitidos.push(a.nombre); continue; }
    if (a.tipo === "application/pdf") bytesPdf += buf.length;
    if (a.tipo === "application/pdf") {
      contenido.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") }, title: a.nombre });
    } else if ((IMG as readonly string[]).includes(a.tipo)) {
      contenido.push({ type: "image", source: { type: "base64", media_type: a.tipo as (typeof IMG)[number], data: buf.toString("base64") } });
    } else {
      contenido.push({ type: "text", text: `Archivo «${a.nombre}»:\n${buf.toString("utf8").slice(0, 200000)}` });
    }
  }
  const otros = opts.archivos.filter((a) => a.paraIA !== false && !contenido.some((c) => "title" in c && c.title === a.nombre)).map((a) => a.nombre);
  if (otros.length) contenido.push({ type: "text", text: `Archivos adjuntos recibidos (no todos se pudieron leer): ${opts.archivos.filter((a) => a.paraIA !== false).map((a) => a.nombre).join(", ")}${omitidos.length ? `. Omitidos por tamaño: ${omitidos.join(", ")}` : ""}.` });

  let pista = "";
  if (opts.interestId) {
    const { data: i } = await supabase.from("interests").select("ref_inicial, nombre").eq("id", opts.interestId).maybeSingle();
    if (i) pista = `\n\nLa persona indicó que este material corresponde al interés ${i.ref_inicial} (${i.nombre}).`;
  }
  const texto = opts.texto?.trim();
  contenido.push({ type: "text", text: `${texto ? `Texto capturado:\n${texto}\n\n` : ""}Extrae la información para el CRM.${pista}` });

  const catalogo = await catalogoParaIA(supabase);
  const ext = normalizarExtraccion(await estructurado({ esquema: EsquemaExtraccion, sistema: sistemaExtraccion(catalogo, hoyISO()), contenido, effort: "medium" }));
  const { candidatos, existentes } = await buscarCandidatos(supabase, ext, opts.interestId ?? null);

  const { data: item, error } = await supabase
    .from("inbox_items")
    .insert({
      origen: opts.origen,
      texto: opts.texto ?? null,
      archivos: opts.archivos,
      extraccion: { ...ext, candidatos, existentes },
      remitente_correo: opts.remitente ?? null,
      created_by: opts.createdBy ?? null,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { inboxId: item.id as string, extraccion: ext, candidatos, existentes };
}

// ======================================================================
// Procesamiento automático de correos reenviados
// ======================================================================
const NUMERO_RME = /^[A-Z]{2,6}(-[A-Z]{2,4})?[-‑ ]?\d{2,6}/i;

export type Decision =
  | { auto: true; destino: { modo: "existente"; interestId: string } | { modo: "nuevo"; ref_inicial: string }; razon: string }
  | { auto: false; razon: string };

export { mismaEmpresa } from "./empresas";
import { mismaEmpresa } from "./empresas";

/** Prefijo de un número de notice de RME (MON-02379 → MON; CE-JAP0563 → CE-JAP). null si no es un número de RME. */
export function prefijoNotice(numero: string): string | null {
  const m = numero.trim().toUpperCase().match(/^([A-Z]{2,6}(?:-[A-Z]{2,4})?)[-‑ ]?\d{2,6}/);
  return m && !/^(ECO|DEP|RE)$/.test(m[1]) ? m[1] : null;
}

export type ContextoDestino = { nombre: string; rme: string | null; prefijos: string[] };

/** Decide si un correo se puede aplicar solo y a qué interés. Ante la duda, lo deja para revisión. */
export function decidir(ext: Extraccion, candidatos: Candidato[], destino?: ContextoDestino | null): Decision {
  if (!ext.es_tema_inversion) return { auto: false, razon: "No parece tratar de un interés de inversión." };
  if (!ext.notices.length) return { auto: false, razon: "No se identificó ninguna comunicación en el correo." };
  const [top, segundo] = candidatos;
  if (top && top.fuerza >= 8) {
    if (segundo && segundo.fuerza >= 8 && segundo.fuerza >= top.fuerza * 0.6)
      return { auto: false, razon: `Podría pertenecer a «${top.nombre}» o a «${segundo.nombre}».` };
    // Verificación antes de aplicar: ¿de verdad es la misma empresa y la misma RME?
    if (destino) {
      const empresas = [ext.interes.nombre, ...ext.notices.flatMap((n) => n.empresas)].filter((x): x is string => !!x);
      if (empresas.length && !empresas.some((e) => mismaEmpresa(e, destino.nombre)))
        return { auto: false, razon: `Coincidió con «${destino.nombre}» (${top.razon}), pero el material trata de «${empresas[0]}». Revisa a qué interés pertenece.` };
      const nuevos = ext.notices.filter((n) => n.direccion === "entrante").map((n) => prefijoNotice(n.numero)).filter((x): x is string => !!x);
      const ajeno = nuevos.find((p) => destino.prefijos.length > 0 && !destino.prefijos.includes(p));
      const rmeExt = ext.interes.rme?.trim().toLowerCase();
      if (ajeno && rmeExt && destino.rme && rmeExt !== destino.rme.trim().toLowerCase())
        return { auto: false, razon: `El notice ${ajeno}… es de ${ext.interes.rme}, pero «${destino.nombre}» lo lleva ${destino.rme}. Revisa a qué interés pertenece.` };
    }
    return { auto: true, destino: { modo: "existente", interestId: top.id }, razon: top.razon };
  }
  const entrante = ext.notices.find((n) => n.direccion === "entrante" && NUMERO_RME.test(n.numero.trim()) && !/^ECO/i.test(n.numero.trim()));
  if (entrante && ext.interes.nombre && !(top && top.fuerza >= 3)) {
    return { auto: true, destino: { modo: "nuevo", ref_inicial: entrante.numero.trim() }, razon: `Interés nuevo reportado en ${entrante.numero}.` };
  }
  if (top) return { auto: false, razon: `Quizá pertenece a «${top.nombre}» (${top.razon}), pero no hay certeza.` };
  return { auto: false, razon: "No se identificó a qué interés pertenece ni un notice inicial de una RME." };
}

/** Correos de los miembros activos con permisos de edición (sus notas cuentan como instrucciones del equipo). */
async function correosDelEquipo(sb: SupabaseClient): Promise<Set<string>> {
  const { data } = await sb.from("allowed_emails").select("email, team_members(activo, rol)");
  return new Set(
    ((data ?? []) as unknown as { email: string; team_members: { activo: boolean; rol: string } | null }[])
      .filter((x) => x.team_members?.activo && x.team_members.rol !== "lector")
      .map((x) => x.email.toLowerCase()),
  );
}

async function contextoDestino(sb: SupabaseClient, interestId: string | undefined): Promise<ContextoDestino | null> {
  if (!interestId) return null;
  const [{ data: i }, { data: ns }] = await Promise.all([
    sb.from("interest_summary").select("nombre, rme_nombre").eq("id", interestId).maybeSingle(),
    sb.from("notice_interests").select("notices(numero, direccion)").eq("interest_id", interestId),
  ]);
  if (!i) return null;
  const prefijos = ((ns ?? []) as unknown as { notices: { numero: string; direccion: string } | null }[])
    .filter((x) => x.notices?.direccion === "entrante")
    .map((x) => prefijoNotice(x.notices!.numero))
    .filter((x): x is string => !!x);
  return { nombre: i.nombre as string, rme: (i.rme_nombre as string | null) ?? null, prefijos: [...new Set(prefijos)] };
}

/** Lee un correo reenviado y, si no hay dudas, lo aplica directamente al CRM. */
export async function procesarCorreoAutomatico(
  sb: SupabaseClient,
  opts: { texto: string; archivos: ArchivoCaptura[]; memberId: string; remitente: string },
) {
  const r = await procesarCaptura(sb, { texto: opts.texto, archivos: opts.archivos, origen: "correo", createdBy: opts.memberId, remitente: opts.remitente });
  const ext = r.extraccion;
  // ¿El equipo indica en su nota que lo aprobó (o que se rechazó) en el PDE?
  const senalPDE = detectarPDE(opts.texto, await correosDelEquipo(sb), opts.remitente);
  let d = decidir(ext, r.candidatos, await contextoDestino(sb, r.candidatos[0]?.id));
  if (d.auto && senalPDE && senalPDE.tipo !== "aprobado")
    d = {
      auto: false,
      razon:
        senalPDE.tipo === "duda"
          ? `La nota menciona el PDE («${senalPDE.frase}»), pero no queda claro si lo aprueban. Confirma el estado en el PDE.`
          : `La nota indica que se rechazó en el PDE («${senalPDE.frase}»). Confírmalo y anota el motivo.`,
    };
  if (!d.auto) {
    await sb.from("inbox_items").update({ automatico: true, resultado: { aplicado: false, razon: d.razon, pde: senalPDE } }).eq("id", r.inboxId);
    return { aplicado: false as const, razon: d.razon, inboxId: r.inboxId };
  }
  const { aplicarAlCRM } = await import("./aplicar");
  const resumen = await aplicarAlCRM(
    sb,
    {
      destino: d.destino,
      datos: ext.interes,
      actualizarDatos: true,
      notices: ext.notices.map((n) => {
        const ex = r.existentes.find((e) => e.numero.replace(/\s/g, "").toUpperCase() === n.numero.replace(/\s/g, "").toUpperCase());
        return { ...n, incluir: true, existenteId: ex?.noticeId ?? null };
      }),
      etapa: ext.etapa_sugerida ? { etapa: ext.etapa_sugerida, estatus: "activo", motivo: `Correo reenviado: ${ext.justificacion_etapa ?? ""}`.slice(0, 400) } : null,
      tareas: ext.tareas_sugeridas.map((t) => t.titulo),
      gestiones: ext.gestiones,
      archivos: opts.archivos,
      anexosDe: ext.anexos_de_notice,
      personas: ext.personas,
      origen: "correo",
      pde: senalPDE?.tipo === "aprobado" ? { estado: "preaprobado", motivo: `Aprobado para el PDE por ${senalPDE.autor} («${senalPDE.frase}»)` } : null,
      inboxId: r.inboxId,
    },
    { memberId: opts.memberId, sistema: true, modoDatos: "solo_vacios", soloAvanzar: true },
  );
  await sb
    .from("inbox_items")
    .update({
      estatus: "procesado",
      automatico: true,
      interest_id: resumen.interestId,
      processed_at: new Date().toISOString(),
      resultado: { aplicado: true, razon: d.razon, ...resumen, tambien_menciona: ext.intereses_adicionales, pde_senal: senalPDE },
    })
    .eq("id", r.inboxId);
  const { intentarResumen } = await import("./resumen");
  await intentarResumen(sb, resumen.interestId);
  return { aplicado: true as const, resumen, inboxId: r.inboxId };
}
