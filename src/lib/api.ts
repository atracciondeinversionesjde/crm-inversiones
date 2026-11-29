import "server-only";
import { NextResponse } from "next/server";
import { ErrorIA } from "./ia";
import { supabaseServer } from "./supabase/server";
import type { Miembro } from "./tipos";

export async function sesionApi(requiereEdicion = true) {
  const supabase = await supabaseServer();
  const { data: id } = await supabase.rpc("current_member_id");
  if (!id) return { error: NextResponse.json({ error: "No autorizado" }, { status: 401 }) } as const;
  const { data: miembro } = await supabase.from("team_members").select("*").eq("id", id).single<Miembro>();
  if (!miembro || (requiereEdicion && miembro.rol === "lector"))
    return { error: NextResponse.json({ error: "Tu usuario es de solo lectura." }, { status: 403 }) } as const;
  return { supabase, miembro } as const;
}

export function errorJson(e: unknown) {
  const msg = e instanceof ErrorIA ? e.message : e instanceof Error ? e.message : "Error inesperado";
  if (!(e instanceof ErrorIA)) console.error(e);
  return NextResponse.json({ error: msg }, { status: e instanceof ErrorIA ? 422 : 500 });
}
