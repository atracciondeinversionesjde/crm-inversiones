import { cargarIntereses } from "@/lib/datos";
import { hoyISO } from "@/lib/formato";
import { detectarRevisiones } from "@/lib/revision";
import { sesion } from "@/lib/sesion";
import type { Hito } from "@/lib/tipos";
import { Tablero, type LogroTablero } from "./Tablero";

export default async function Inicio({ searchParams }: PageProps<"/">) {
  const { supabase } = await sesion();
  const [intereses, { data: hitos }, revisiones, sp] = await Promise.all([
    cargarIntereses(supabase),
    supabase.from("notices").select("id, fecha, hito, remitente, notice_interests(interest_id)").not("hito", "is", null).order("fecha", { ascending: false }),
    detectarRevisiones(supabase),
    searchParams,
  ]);
  const logros: LogroTablero[] = ((hitos ?? []) as unknown as { id: string; fecha: string | null; hito: Hito; remitente: string | null; notice_interests: { interest_id: string }[] }[]).flatMap(
    (h) => h.notice_interests.map((ni) => ({ noticeId: h.id, fecha: h.fecha, hito: h.hito, remitente: h.remitente, interestId: ni.interest_id })),
  );
  const inicial = Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v ?? ""])) as Record<string, string>;
  return <Tablero intereses={intereses} logros={logros} porRevisar={revisiones.length} hoy={hoyISO()} inicial={inicial} />;
}
