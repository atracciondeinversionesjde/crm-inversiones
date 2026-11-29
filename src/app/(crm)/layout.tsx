import { Navegacion } from "@/components/Navegacion";
import { sesion } from "@/lib/sesion";

export default async function CrmLayout({ children }: LayoutProps<"/">) {
  const { miembro, esAdmin, supabase } = await sesion();
  const { count } = await supabase.from("inbox_items").select("id", { count: "exact", head: true }).in("estatus", ["pendiente", "error"]);
  return (
    <>
      <Navegacion nombre={miembro.nombre} esAdmin={esAdmin} pendientesBandeja={count ?? 0} />
      <main className="max-w-[1400px] mx-auto px-4 py-6">{children}</main>
    </>
  );
}
