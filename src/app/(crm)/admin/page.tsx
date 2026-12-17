import { sesion } from "@/lib/sesion";
import { Admin } from "./Admin";

export default async function PaginaAdmin() {
  const { supabase, esAdmin, miembro } = await sesion();
  if (!esAdmin) return <p className="card p-6">Solo los administradores pueden ver esta sección.</p>;
  const [{ data: equipo }, { data: correos }, { data: actores }, { data: cc }, { data: contactos }, { count: sinResumen }] = await Promise.all([
    supabase.from("team_members").select("*").order("nombre"),
    supabase.from("allowed_emails").select("email, member_id").order("email"),
    supabase.from("actors").select("id, nombre, siglas, tipo, correo, region, prefijo_ref, pais").order("tipo").order("nombre"),
    supabase.from("cc_rules").select("*").order("region"),
    supabase.from("contactos").select("*").order("nombre"),
    supabase.from("interests").select("id", { count: "exact", head: true }).is("resumen_ejecutivo", null).neq("estatus", "descartado"),
  ]);
  return (
    <Admin
      equipo={equipo ?? []}
      correos={correos ?? []}
      actores={actores ?? []}
      cc={cc ?? []}
      contactos={contactos ?? []}
      sinResumen={sinResumen ?? 0}
      yo={miembro.id}
    />
  );
}
