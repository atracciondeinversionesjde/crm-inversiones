/**
 * Detección de la aprobación para el PDE en los correos reenviados al CRM.
 *
 * Solo cuenta lo que escribe el equipo (cualquier miembro con permisos de edición), no lo que dicen
 * las RMEs o las empresas en el hilo: se toman las notas del equipo que encabezan el correo
 * (antes del primer mensaje de alguien externo). El destinatario no importa.
 *   - «aprobado para PDE», «pre-aprobado para el PDE», «PDE: aprobado» → aprobado (se marca pre-aprobado)
 *   - «rechazado en el PDE», «no se registró en el PDE» → rechazado (siempre se confirma en Capturar)
 *   - cualquier otra mención del PDE en la nota del equipo → duda (se pregunta en Capturar)
 */
export type SenalPDE = { tipo: "aprobado" | "rechazado" | "duda"; frase: string; autor: string };

const plano = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const correoEn = (s: string) => s.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/)?.[0]?.toLowerCase() ?? "";

const APROBADO = [
  /\b(pre[-\s]?)?aprobad[oa]s?\s+(para|en|al)\s+(el\s+)?(registro\s+(en|del)\s+(el\s+)?)?pde\b/,
  /\b(pre[-\s]?)?aprobad[oa]s?\s+pde\b/,
  /\bpde\s*[:\-–]\s*(pre[-\s]?)?aprobad[oa]s?\b/,
  /\bpde\s+(pre[-\s]?)?aprobad[oa]s?\b/,
];
const RECHAZADO = [
  /\brechazad[oa]s?\s+(en|para|por)\s+(el\s+)?pde\b/,
  /\bpde\s*[:\-–]\s*rechazad[oa]s?\b/,
  /\bno\s+(se\s+)?(registr\w+|public\w+|aprob\w+|qued\w+)\s+(en\s+)?(el\s+)?pde\b/,
];
const MENCION = /\b(pde|pipe)\b/;
const NEGACION = /\b(no|aun no|todavia no|sin)\s+(esta\s+|ha\s+sido\s+|fue\s+|ser\s+)?$/;

// Encabezados que abren un mensaje anterior dentro del hilo
const SEPARADOR = /^-{3,}\s*(forwarded message|mensaje reenviado|original message|mensaje original)\s*-{3,}\s*$/;
const ADJUNTO = /^--- correo adjunto/;
const RESPUESTA = /^(el|on)\b.{4,240}\b(escribio|wrote)\s*:\s*$/;
const DE = /^(de|from)\s*:/;

type Segmento = { autor: string; lineas: string[] };

function segmentar(texto: string, remitente: string): Segmento[] {
  const lineas = texto.split(/\r?\n/).map((l) => l.replace(/^(\s*>)+\s?/, ""));
  const segs: Segmento[] = [{ autor: remitente.toLowerCase(), lineas: [] }];
  let buscandoDe = 0; // líneas restantes para encontrar el «De:» del encabezado
  for (let k = 0; k < lineas.length; k++) {
    const l = lineas[k];
    const p = plano(l.trim());
    const conSig = plano(`${l.trim()} ${lineas[k + 1]?.trim() ?? ""}`);
    if (SEPARADOR.test(p) || ADJUNTO.test(p)) {
      segs.push({ autor: "", lineas: [] });
      buscandoDe = 8;
      continue;
    }
    if (RESPUESTA.test(p) || (p.length > 4 && /^(el|on)\b/.test(p) && RESPUESTA.test(conSig))) {
      segs.push({ autor: correoEn(conSig), lineas: [] });
      if (!RESPUESTA.test(p)) k++;
      continue;
    }
    if (DE.test(p) && (buscandoDe > 0 || /^(enviado|sent|fecha|date)\s*:/.test(plano(lineas[k + 1]?.trim() ?? "")))) {
      if (buscandoDe <= 0) segs.push({ autor: "", lineas: [] }); // encabezado de Outlook sin separador
      segs[segs.length - 1].autor = correoEn(l);
      buscandoDe = 5; // sigue saltando el resto del encabezado (Para, CC, Fecha, Asunto)
      continue;
    }
    if (buscandoDe > 0) {
      buscandoDe--;
      if (/^(para|to|cc|fecha|date|asunto|subject|enviado|sent)\s*:/.test(p)) continue;
    }
    segs[segs.length - 1].lineas.push(l);
  }
  return segs;
}

export function detectarPDE(texto: string, equipo: Set<string>, remitente: string): SenalPDE | null {
  const segs = segmentar(texto, remitente);
  let duda: SenalPDE | null = null;
  for (const [n, s] of segs.entries()) {
    const esEquipo = !!s.autor && equipo.has(s.autor);
    if (!esEquipo) {
      if (n === 0) continue; // el reenvío sin nota propia
      break; // a partir del primer mensaje externo ya no son instrucciones del equipo
    }
    // En la primera parte, el asunto del reenvío trae el asunto original: solo cuenta para frases explícitas
    const cuerpo = s.lineas.filter((l) => !/^(Reenviado al CRM por|Asunto del reenvío):/.test(l));
    const asunto = n === 0 ? s.lineas.find((l) => l.startsWith("Asunto del reenvío:")) ?? "" : "";
    const t = plano(cuerpo.join("\n"));
    const frase = (m: RegExpMatchArray, fuente: string) => {
      const i = m.index ?? 0;
      return fuente.slice(Math.max(0, i - 30), i + m[0].length + 30).replace(/\s+/g, " ").trim();
    };
    for (const re of RECHAZADO) {
      const m = t.match(re);
      if (m) return { tipo: "rechazado", frase: frase(m, t), autor: s.autor };
    }
    for (const fuente of [t, plano(asunto)]) {
      for (const re of APROBADO) {
        const m = fuente.match(re);
        if (!m) continue;
        const antes = fuente.slice(Math.max(0, (m.index ?? 0) - 20), m.index ?? 0);
        if (NEGACION.test(antes)) return { tipo: "duda", frase: frase(m, fuente), autor: s.autor };
        return { tipo: "aprobado", frase: frase(m, fuente), autor: s.autor };
      }
    }
    const m = t.match(MENCION);
    if (m && !duda) duda = { tipo: "duda", frase: frase(m, t), autor: s.autor };
  }
  return duda;
}
