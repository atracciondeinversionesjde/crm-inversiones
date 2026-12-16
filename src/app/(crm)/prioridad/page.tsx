import { cargarIntereses, cargarPesos } from "@/lib/datos";
import { sesion } from "@/lib/sesion";
import { Metodologia } from "./Metodologia";

export default async function PaginaPrioridad() {
  const { supabase, esAdmin } = await sesion();
  const [intereses, pesos] = await Promise.all([cargarIntereses(supabase), cargarPesos(supabase)]);
  return <Metodologia intereses={intereses} pesos={pesos} editable={esAdmin} />;
}
