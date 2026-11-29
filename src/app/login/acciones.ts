"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

export type EstadoLogin = { paso: "correo" | "codigo"; email?: string; error?: string; aviso?: string };

export async function enviarCodigo(_: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { paso: "correo", error: "Escribe un correo válido." };
  const supabase = await supabaseServer();
  const { data: ok, error: e1 } = await supabase.rpc("email_autorizado", { p_email: email });
  if (e1) return { paso: "correo", error: "No se pudo verificar el correo. Intenta de nuevo." };
  if (!ok)
    return {
      paso: "correo",
      error: "Este correo no tiene acceso al CRM. Pide a un administrador que lo agregue.",
    };
  const h = await headers();
  const origen = h.get("origin") ?? `https://${h.get("host")}`;
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, emailRedirectTo: `${origen}/auth/confirm` },
  });
  if (error) return { paso: "correo", error: `No se pudo enviar el código: ${error.message}` };
  return { paso: "codigo", email, aviso: `Enviamos un código de acceso a ${email}.` };
}

export async function verificarCodigo(_: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const token = String(form.get("codigo") ?? "").replace(/\s/g, "");
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
  if (error) return { paso: "codigo", email, error: "El código no es válido o ya expiró." };
  redirect("/");
}
