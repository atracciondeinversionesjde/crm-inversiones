import { cargarIntereses, cargarPesos } from "@/lib/datos";
import { hoyISO, sumarDias } from "@/lib/formato";
import { detectarRevisiones } from "@/lib/revision";
import { sesion } from "@/lib/sesion";
import type { Hito } from "@/lib/tipos";
import { Tablero, type LogroTablero } from "./Tablero";

export default async function Inicio() {
  const { supabase } = await sesion();
  const desde = sumarDias(hoyISO(), -365);
  const [intereses, pesos, { data: hitos }, revisiones] = await Promise.all([
    cargarIntereses(supabase),
    cargarPesos(supabase),
    supabase.from("notices").select("id, fecha, hito, remitente, notice_interests(interest_id)").not("hito", "is", null).gte("fecha", desde).order("fecha", { ascending: false }),
    detectarRevisiones(supabase),
  ]);
  const logros: LogroTablero[] = ((hitos ?? []) as unknown as { id: string; fecha: string | null; hito: Hito; remitente: string | null; notice_interests: { interest_id: string }[] }[]).flatMap(
    (h) => h.notice_interests.map((ni) => ({ noticeId: h.id, fecha: h.fecha, hito: h.hito, remitente: h.remitente, interestId: ni.interest_id })),
  );
  return <Tablero intereses={intereses} pesos={pesos} logros={logros} porRevisar={revisiones.length} />;
}
