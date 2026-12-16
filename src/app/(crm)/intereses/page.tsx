import { cargarIntereses, cargarPesos } from "@/lib/datos";
import { sesion } from "@/lib/sesion";
import { ListaIntereses } from "./ListaIntereses";

export default async function Intereses({ searchParams }: PageProps<"/intereses">) {
  const { supabase } = await sesion();
  const [intereses, pesos, sp] = await Promise.all([cargarIntereses(supabase), cargarPesos(supabase), searchParams]);
  const inicial = Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v ?? ""]));
  return <ListaIntereses intereses={intereses} pesos={pesos} inicial={inicial as Record<string, string>} />;
}
