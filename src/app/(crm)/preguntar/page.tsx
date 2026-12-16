import { sesion } from "@/lib/sesion";
import { Preguntar } from "./Preguntar";

export default async function PaginaPreguntar({ searchParams }: PageProps<"/preguntar">) {
  const { supabase } = await sesion();
  const sp = await searchParams;
  const { data } = await supabase.from("interests").select("id, nombre, ref_inicial, etapa, estatus, origen_registro").order("nombre");
  return <Preguntar intereses={data ?? []} inicial={typeof sp.q === "string" ? sp.q : ""} />;
}
