import { cargarIntereses, cargarPesos } from "@/lib/datos";
import { sesion } from "@/lib/sesion";
import { Tablero } from "./Tablero";

export default async function Inicio() {
  const { supabase } = await sesion();
  const [intereses, pesos] = await Promise.all([cargarIntereses(supabase), cargarPesos(supabase)]);
  return <Tablero intereses={intereses} pesos={pesos} />;
}
