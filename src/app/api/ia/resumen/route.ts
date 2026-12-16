import { NextResponse } from "next/server";
import { errorJson, sesionApi } from "@/lib/api";
import { generarResumen } from "@/lib/resumen";

export const maxDuration = 120;

export async function POST(req: Request) {
  const s = await sesionApi();
  if ("error" in s) return s.error;
  try {
    const { interestId } = (await req.json()) as { interestId: string };
    const resumen = await generarResumen(s.supabase, interestId);
    return NextResponse.json({ resumen });
  } catch (e) {
    return errorJson(e);
  }
}
