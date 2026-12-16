import type { Consulta } from "@/lib/consultas";
import { sesion } from "@/lib/sesion";
import { Preguntar } from "./Preguntar";

export default async function PaginaPreguntar({ searchParams }: PageProps<"/preguntar">) {
  const { supabase, miembro, esAdmin } = await sesion();
  const sp = await searchParams;
  const [{ data }, { data: historial }, { data: miembros }] = await Promise.all([
    supabase.from("interests").select("id, nombre, ref_inicial, etapa, estatus, origen_registro").order("nombre"),
    supabase.from("consultas").select("*").order("created_at", { ascending: false }).limit(500),
    supabase.from("team_members").select("id, iniciales, nombre"),
  ]);
  return (
    <Preguntar
      intereses={data ?? []}
      historialInicial={(historial ?? []) as Consulta[]}
      miembros={miembros ?? []}
      yo={miembro.id}
      esAdmin={esAdmin}
      inicial={typeof sp.q === "string" ? sp.q : ""}
      consultaInicial={typeof sp.c === "string" ? sp.c : ""}
    />
  );
}
