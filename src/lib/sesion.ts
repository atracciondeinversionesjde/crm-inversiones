import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { supabaseServer } from "./supabase/server";
import type { Miembro } from "./tipos";

/** Sesión del usuario actual. Si no es miembro autorizado, lo manda al login. */
export const sesion = cache(async () => {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: id } = await supabase.rpc("current_member_id");
  if (!id) redirect("/login?error=no-autorizado");
  const { data: miembro } = await supabase.from("team_members").select("*").eq("id", id).single<Miembro>();
  if (!miembro) redirect("/login?error=no-autorizado");
  return { supabase, user, miembro, puedeEditar: miembro.rol !== "lector", esAdmin: miembro.rol === "admin" };
});

export async function requiereEditor() {
  const s = await sesion();
  if (!s.puedeEditar) throw new Error("Tu usuario es de solo lectura.");
  return s;
}

export async function requiereAdmin() {
  const s = await sesion();
  if (!s.esAdmin) throw new Error("Solo un administrador puede hacer esto.");
  return s;
}
