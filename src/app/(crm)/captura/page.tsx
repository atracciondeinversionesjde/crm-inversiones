import { sesion } from "@/lib/sesion";
import { Captura } from "./Captura";

export default async function PaginaCaptura({ searchParams }: PageProps<"/captura">) {
  const { supabase, puedeEditar } = await sesion();
  const sp = await searchParams;
  const [{ data: intereses }, { data: bandeja }] = await Promise.all([
    supabase.from("interests").select("id, ref_inicial, nombre").order("nombre"),
    supabase.from("inbox_items").select("id, origen, texto, archivos, extraccion, created_at, remitente_correo, estatus, error").in("estatus", ["pendiente", "error"]).order("created_at", { ascending: false }).limit(30),
  ]);
  if (!puedeEditar) return <p className="card p-6">Tu usuario es de solo lectura.</p>;
  return (
    <Captura
      intereses={intereses ?? []}
      bandeja={bandeja ?? []}
      interesInicial={typeof sp.interes === "string" ? sp.interes : null}
    />
  );
}
