/** Comparación de nombres de empresa (sin dependencias de servidor). */
const PALABRAS_VACIAS = new Set(["de", "del", "la", "el", "los", "las", "and", "the", "co", "ltd", "inc", "sa", "cv", "llc", "llp", "group", "grupo", "company", "corporation", "corp", "limited", "international", "industries", "gmbh", "pvt", "private", "holdings", "holding", "technologies", "technology", "tech", "mexico", "latinoamericana", "latam", "solutions", "global", "energy", "systems"]);
export const palabrasNombre = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !PALABRAS_VACIAS.has(w));

/** true si dos nombres de empresa comparten alguna palabra significativa (o uno contiene al otro). */
export function mismaEmpresa(a: string, b: string): boolean {
  const pa = palabrasNombre(a), pb = palabrasNombre(b);
  if (!pa.length || !pb.length) return true; // sin información suficiente: no bloquea
  return pa.some((w) => pb.some((v) => v === w || (w.length >= 5 && v.startsWith(w)) || (v.length >= 5 && w.startsWith(v))));
}

