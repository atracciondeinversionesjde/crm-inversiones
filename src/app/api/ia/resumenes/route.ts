import { after, NextResponse } from "next/server";
import { errorJson, sesionApi } from "@/lib/api";
import { intentarResumen } from "@/lib/resumen";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Genera en segundo plano los resúmenes ejecutivos que faltan (solo administradores). */
export async function POST() {
  const s = await sesionApi();
  if ("error" in s) return s.error;
  if (s.miembro.rol !== "admin") return NextResponse.json({ error: "Solo administradores" }, { status: 403 });
  try {
    const { data } = await s.supabase.from("interests").select("id").is("resumen_ejecutivo", null).neq("estatus", "descartado");
    const ids = (data ?? []).map((x) => x.id as string);
    after(async () => {
      const sb = supabaseAdmin();
      for (let k = 0; k < ids.length; k += 4) await Promise.all(ids.slice(k, k + 4).map((id) => intentarResumen(sb, id)));
      console.log(`Resúmenes generados: ${ids.length}`);
    });
    return NextResponse.json({ pendientes: ids.length });
  } catch (e) {
    return errorJson(e);
  }
}
