/** Historial de «Pregúntale al CRM»: normalización y búsqueda de preguntas ya hechas. */

export type Consulta = {
  id: string;
  pregunta: string;
  pregunta_norm: string;
  respuesta: string;
  intereses: { id: string; nombre: string; ref: string }[];
  autor_id: string | null;
  created_at: string;
};

const VACIAS = new Set(
  "que cual cuales cuanto cuanta cuantos cuantas como donde quien quienes cuando del las los una unos unas con por para sobre hay han ese esta este estos estas son sus mas pero que tiene tienen hemos traemos".split(" "),
);

/** Minúsculas, sin acentos ni signos, espacios simples. Dos preguntas con el mismo resultado se consideran iguales. */
export function normalizarPregunta(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, " ")
    .trim();
}

const palabras = (norm: string) => new Set(norm.split(" ").filter((w) => w.length > 2 && !VACIAS.has(w)));

/** Parecido entre 0 y 1 según las palabras con contenido que comparten. */
export function parecido(a: string, b: string): number {
  const pa = palabras(a);
  const pb = palabras(b);
  if (!pa.size || !pb.size) return 0;
  let comunes = 0;
  for (const w of pa) if (pb.has(w)) comunes++;
  return comunes / Math.max(pa.size, pb.size);
}

/** Preguntas del historial parecidas a la que se está escribiendo (la más reciente primero en empates). */
export function parecidas(texto: string, historial: Consulta[], max = 3): Consulta[] {
  const n = normalizarPregunta(texto);
  if (n.length < 6) return [];
  const vistas = new Set<string>();
  return historial
    .map((c) => ({ c, p: c.pregunta_norm === n ? 1 : parecido(n, c.pregunta_norm) }))
    .filter(({ p }) => p >= 0.5)
    .sort((x, y) => y.p - x.p || y.c.created_at.localeCompare(x.c.created_at))
    .filter(({ c }) => !vistas.has(c.pregunta_norm) && vistas.add(c.pregunta_norm))
    .slice(0, max)
    .map(({ c }) => c);
}
