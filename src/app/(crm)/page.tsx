import { cargarIntereses } from "@/lib/datos";
import { sesion } from "@/lib/sesion";
import { Tablero } from "./Tablero";

export default async function Inicio() {
  const { supabase } = await sesion();
  const intereses = await cargarIntereses(supabase);
  return <Tablero intereses={intereses} />;
}
