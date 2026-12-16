import { cargarGestiones, cargarIntereses, cargarPesos, cargarTareas } from "@/lib/datos";
import { accionesSugeridas } from "@/lib/reglas";
import { sesion } from "@/lib/sesion";
import { MiSemana } from "./MiSemana";

export default async function Semana() {
  const { supabase, miembro, puedeEditar } = await sesion();
  const [intereses, gestiones, tareas, { data: equipo }, pesos] = await Promise.all([
    cargarIntereses(supabase),
    cargarGestiones(supabase),
    cargarTareas(supabase),
    supabase.from("team_members").select("id, iniciales").eq("activo", true),
    cargarPesos(supabase),
  ]);
  const acciones = accionesSugeridas(intereses, gestiones, tareas, pesos);
  const tareasPorId = Object.fromEntries(tareas.map((t) => [t.id, t]));
  const iniciales = Object.fromEntries((equipo ?? []).map((m) => [m.id, m.iniciales]));
  return (
    <MiSemana
      acciones={acciones}
      tareasPorId={tareasPorId}
      iniciales={iniciales}
      miembroId={miembro.id}
      nombre={miembro.nombre.split(" ")[0]}
      puedeEditar={puedeEditar}
    />
  );
}
