import { sesion } from "@/lib/sesion";
import { ListaNotices, type FilaNotice } from "./ListaNotices";

export default async function Notices() {
  const { supabase } = await sesion();
  const { data } = await supabase
    .from("notices")
    .select("id, numero, fecha, canal, direccion, remitente, destinatarios, asunto, resumen, drive_url, created_at, origen, team_members(iniciales), notice_interests(interests(id, nombre, ref_inicial))")
    .order("fecha", { ascending: false, nullsFirst: false })
    .limit(5000);
  return <ListaNotices notices={(data ?? []) as unknown as FilaNotice[]} />;
}
