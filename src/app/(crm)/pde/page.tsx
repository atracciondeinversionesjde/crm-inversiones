import { sesion } from "@/lib/sesion";
import type { InterestSummary } from "@/lib/tipos";
import { Corte, type Pendiente } from "./Corte";

export default async function PDE() {
  const { supabase, puedeEditar } = await sesion();
  const [{ data: ints }, { data: movs }] = await Promise.all([
    supabase.from("interest_summary").select("*").or("pipe_registro.eq.preaprobado,reconocimiento.eq.preaprobado"),
    supabase.from("pde_movimientos").select("edicion, a, created_at").not("edicion", "is", null).order("created_at", { ascending: false }).limit(2000),
  ]);
  const pendientes: Pendiente[] = [];
  for (const i of (ints ?? []) as InterestSummary[]) {
    const base = { id: i.id, nombre: i.nombre, ref: i.ref_inicial, rme: i.rme_nombre, monto: i.etapa === "aterrizado" ? i.monto_aterrizado_usd ?? i.monto_usd : i.monto_usd, desde: i.pde_desde };
    if (i.pipe_registro === "preaprobado") pendientes.push({ ...base, via: "interes" });
    if (i.etapa === "aterrizado" && i.reconocimiento === "preaprobado") pendientes.push({ ...base, via: "aterrizada" });
  }
  pendientes.sort((a, b) => (a.desde ?? "").localeCompare(b.desde ?? ""));
  // Cortes anteriores: por edición, cuántos se registraron y cuántos se rechazaron
  const ediciones = new Map<string, { registrados: number; rechazados: number; fecha: string }>();
  for (const m of movs ?? []) {
    const e = ediciones.get(m.edicion!) ?? { registrados: 0, rechazados: 0, fecha: m.created_at };
    if (m.a === "rechazado") e.rechazados++;
    else if (m.a === "aprobado" || m.a === "registrado_pde") e.registrados++;
    ediciones.set(m.edicion!, e);
  }
  return <Corte pendientes={pendientes} ediciones={[...ediciones.entries()].map(([nombre, e]) => ({ nombre, ...e }))} puedeEditar={puedeEditar} />;
}
