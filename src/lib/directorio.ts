import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Texto de un PDF (para buscar y para leer encabezados de correo). Devuelve "" si no se puede leer. */
export async function textoDePdf(datos: Uint8Array): Promise<string> {
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(datos));
    const { text } = await extractText(pdf, { mergePages: true });
    return (Array.isArray(text) ? text.join("\n") : text).replace(/\u0000/g, "").slice(0, 200000);
  } catch {
    return "";
  }
}

// Dominio → organización del directorio
const DOMINIOS: Record<string, string> = {
  "economia.gob.mx": "SE",
  "energia.gob.mx": "SENER",
  "semarnat.gob.mx": "SEMARNAT",
  "hacienda.gob.mx": "SHCP",
  "sict.gob.mx": "SICT",
  "semar.gob.mx": "SEMAR",
  "salud.gob.mx": "Secretaría de Salud",
  "pemex.com": "Pemex",
  "amsde.mx": "AMSDE",
  "ampip.org.mx": "AMPIP",
  "femia.com.mx": "FEMIA",
  "canieti.org": "CANIETI",
  "amia.com.mx": "AMIA",
  "cmic.org": "CMIC",
  "canacintra.org.mx": "CANACINTRA Nacional",
  "bancomext.com": "Bancomext",
};
const PROPIOS = new Set(["ieg@sre.gob.mx"]);

type Encontrado = { nombre: string; correo: string };

/** Busca pares «Nombre <correo>» en el texto de un correo o notice. */
export function correosEnTexto(texto: string): Encontrado[] {
  const out = new Map<string, Encontrado>();
  const re = /([A-Za-zÁÉÍÓÚÑáéíóúñü'.,\- ]{2,80}?)\s*\\?<\s*([\w.+-]+@[\w-]+(?:\.[\w-]+)+)\s*\\?>/g;
  for (const m of texto.matchAll(re)) {
    let nombre = m[1]
      .replace(/^[;,\s]+|[;,\s]+$/g, "")
      .replace(/^(?:(?:Para|CC|De|Desde|From|To|Cc|Enviado el|Enviado|Asunto)\b\s*:?\s*)+/i, "")
      .trim();
    const correo = m[2].toLowerCase();
    if (PROPIOS.has(correo) || correo.startsWith("noreply") || correo.startsWith("no-reply")) continue;
    if (!nombre || /@/.test(nombre)) nombre = correo;
    // "Apellido Apellido, Nombre" → "Nombre Apellido Apellido"
    const coma = nombre.match(/^([^,]{2,40}),\s*([^,]{2,40})$/);
    if (coma) nombre = `${coma[2]} ${coma[1]}`.trim();
    if (!out.has(correo)) out.set(correo, { nombre, correo });
  }
  return [...out.values()];
}

/**
 * Agrega al directorio los contactos encontrados en un texto.
 * - Buzones institucionales que coinciden con una organización (p. ej. «Consulmex Houston <conhouston@…>») llenan su correo general.
 * - Personas con dominio conocido se agregan como contacto de esa organización.
 * - El resto se agrega en «Por clasificar».
 */
export async function alimentarDirectorio(sb: SupabaseClient, texto: string): Promise<number> {
  const encontrados = correosEnTexto(texto);
  if (!encontrados.length) return 0;
  const { data: actores } = await sb.from("actors").select("id, nombre, siglas, correo");
  const porNombre = new Map((actores ?? []).map((a) => [a.nombre.toLowerCase(), a]));
  const porCorreo = new Map((actores ?? []).filter((a) => a.correo).map((a) => [a.correo!.toLowerCase(), a]));
  let agregados = 0;

  const asegurarActor = async (nombre: string, tipo: string) => {
    const a = porNombre.get(nombre.toLowerCase());
    if (a) return a.id as string;
    const { data } = await sb.from("actors").insert({ nombre, tipo }).select("id").single();
    if (data) porNombre.set(nombre.toLowerCase(), { id: data.id, nombre, siglas: null, correo: null });
    return data?.id as string | undefined;
  };

  for (const e of encontrados) {
    if (porCorreo.has(e.correo)) continue; // ya es el correo general de una organización
    const actorMismoNombre = porNombre.get(e.nombre.toLowerCase());
    if (actorMismoNombre) {
      if (!actorMismoNombre.correo) {
        await sb.from("actors").update({ correo: e.correo }).eq("id", actorMismoNombre.id);
        actorMismoNombre.correo = e.correo;
        porCorreo.set(e.correo, actorMismoNombre);
      }
      continue;
    }
    const dominio = e.correo.split("@")[1];
    let actorId: string | undefined;
    if (DOMINIOS[dominio]) actorId = await asegurarActor(DOMINIOS[dominio], dominio.endsWith(".gob.mx") || dominio === "pemex.com" ? "dependencia_federal" : "camara_asociacion");
    else if (dominio === "sre.gob.mx") {
      // Buzones de áreas de la SRE (Sub., DG, Embamex…) o personas de la Cancillería
      if (/^(Sub\.|DG |Dirección General|Jefatura|Secretar|Agenda|Embamex|Consulmex|Oficina)/i.test(e.nombre)) {
        actorId = await asegurarActor(e.nombre, /^(Embamex)/i.test(e.nombre) ? "embajada" : /^Consulmex/i.test(e.nombre) ? "consulado" : "interno_sre");
        await sb.from("actors").update({ correo: e.correo }).eq("id", actorId!).is("correo", null);
        continue;
      }
      actorId = await asegurarActor("SRE (otras áreas)", "interno_sre");
    } else if (/\.gob\.mx$/.test(dominio)) actorId = await asegurarActor("Gobierno (por clasificar)", "otro");
    else actorId = await asegurarActor("Por clasificar", "otro");
    if (!actorId) continue;
    const { error } = await sb.from("contactos").insert({ actor_id: actorId, nombre: e.nombre, correo: e.correo });
    if (!error) agregados++;
  }
  return agregados;
}
