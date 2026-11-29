import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Anthropic from "@anthropic-ai/sdk";
import { hoyISO } from "./formato";
import { EsquemaExtraccion, estructurado, sistemaExtraccion, type Extraccion } from "./ia";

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
      for (const ni of (n.notice_interests ?? []) as unknown as { interests: { id: string; ref_inicial: string; nombre: string } }[]) {
        if (ni.interests) add({ id: ni.interests.id, ref_inicial: ni.interests.ref_inicial, nombre: ni.interests.nombre, razon: `cita ${n.numero}` }, 10);
      }
    }
  }

  // 2) notices ya registrados (mismo número)
  const existentes: { numero: string; noticeId: string; intereses: string[] }[] = [];
  for (const n of ext.notices) {
    const hit = (porNumero.get(norm(n.numero)) ?? []).find((x) => !n.fecha || !x.fecha || x.fecha === n.fecha);
    if (hit && !/^(MENSAJEWA|LLAMADA|CORREO|VIDEOLLAMADA)/.test(norm(n.numero))) {
      const ints = ((hit.notice_interests ?? []) as unknown as { interests: { id: string; ref_inicial: string; nombre: string } }[]).filter((x) => x.interests);
      existentes.push({ numero: hit.numero, noticeId: hit.id, intereses: ints.map((x) => x.interests.id) });
      for (const x of ints) add({ id: x.interests.id, ref_inicial: x.interests.ref_inicial, nombre: x.interests.nombre, razon: `${hit.numero} ya está registrado` }, 12);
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

export type ArchivoCaptura = { path: string; nombre: string; tipo: string };
const IMG = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;

/** Lee el material capturado con Claude, busca coincidencias y lo deja en la bandeja para revisión. */
export async function procesarCaptura(
  supabase: SupabaseClient,
  opts: { texto?: string | null; archivos: ArchivoCaptura[]; interestId?: string | null; origen: "texto" | "pdf" | "imagen" | "correo"; createdBy?: string | null; remitente?: string | null },
) {
  const contenido: Anthropic.Beta.BetaContentBlockParam[] = [];
  for (const a of opts.archivos) {
    const { data, error } = await supabase.storage.from("adjuntos").download(a.path);
    if (error || !data) throw new Error(`No se pudo leer el archivo ${a.nombre}`);
    const buf = Buffer.from(await data.arrayBuffer());
    if (a.tipo === "application/pdf") {
      contenido.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") }, title: a.nombre });
    } else if ((IMG as readonly string[]).includes(a.tipo)) {
      contenido.push({ type: "image", source: { type: "base64", media_type: a.tipo as (typeof IMG)[number], data: buf.toString("base64") } });
    } else if (a.tipo.startsWith("text/") || a.tipo === "message/rfc822" || /\.(txt|eml|csv)$/i.test(a.nombre)) {
      contenido.push({ type: "text", text: `Archivo «${a.nombre}»:\n${buf.toString("utf8").slice(0, 200000)}` });
    }
    // Otros formatos (Word, Excel…) se conservan como adjunto pero no se leen.
  }

  let pista = "";
  if (opts.interestId) {
    const { data: i } = await supabase.from("interests").select("ref_inicial, nombre").eq("id", opts.interestId).maybeSingle();
    if (i) pista = `\n\nLa persona indicó que este material corresponde al interés ${i.ref_inicial} (${i.nombre}).`;
  }
  const texto = opts.texto?.trim();
  contenido.push({ type: "text", text: `${texto ? `Texto capturado:\n${texto}\n\n` : ""}Extrae la información para el CRM.${pista}` });

  const catalogo = await catalogoParaIA(supabase);
  const ext = await estructurado({ esquema: EsquemaExtraccion, sistema: sistemaExtraccion(catalogo, hoyISO()), contenido, effort: "medium" });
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
