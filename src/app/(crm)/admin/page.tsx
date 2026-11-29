import { sesion } from "@/lib/sesion";
import { Admin } from "./Admin";

export default async function PaginaAdmin() {
  const { supabase, esAdmin, miembro } = await sesion();
  if (!esAdmin) return <p className="card p-6">Solo los administradores pueden ver esta sección.</p>;
  const [{ data: equipo }, { data: correos }, { data: actores }, { data: cc }] = await Promise.all([
    supabase.from("team_members").select("*").order("nombre"),
    supabase.from("allowed_emails").select("email, member_id").order("email"),
    supabase.from("actors").select("id, nombre, tipo, correo, region, prefijo_ref, pais").order("tipo").order("nombre"),
    supabase.from("cc_rules").select("*").order("region"),
  ]);
  return <Admin equipo={equipo ?? []} correos={correos ?? []} actores={actores ?? []} cc={cc ?? []} yo={miembro.id} />;
}
