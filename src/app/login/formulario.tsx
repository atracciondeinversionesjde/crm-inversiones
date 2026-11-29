"use client";
import { useActionState } from "react";
import { enviarCodigo, verificarCodigo, type EstadoLogin } from "./acciones";

export function FormularioLogin({ errorInicial }: { errorInicial?: string }) {
  const [estadoCorreo, accionCorreo, enviando] = useActionState<EstadoLogin, FormData>(enviarCodigo, {
    paso: "correo",
    error: errorInicial,
  });
  const [estadoCodigo, accionCodigo, verificando] = useActionState<EstadoLogin, FormData>(verificarCodigo, {
    paso: "codigo",
  });

  if (estadoCorreo.paso === "codigo") {
    return (
      <form action={accionCodigo} className="space-y-3">
        <p className="text-sm text-ink-2">{estadoCorreo.aviso} Revisa tu bandeja (y la de spam).</p>
        <input type="hidden" name="email" value={estadoCorreo.email} />
        <label className="label" htmlFor="codigo">Código de acceso</label>
        <input id="codigo" name="codigo" inputMode="numeric" autoComplete="one-time-code" className="input text-lg tracking-widest" placeholder="123456" required autoFocus />
        {estadoCodigo.error && <p className="text-sm text-bad">{estadoCodigo.error}</p>}
        <button className="btn btn-primary w-full justify-center" disabled={verificando}>
          {verificando ? "Verificando…" : "Entrar"}
        </button>
        <p className="text-xs text-ink-3">También puedes entrar con el enlace que viene en el correo.</p>
      </form>
    );
  }
  return (
    <form action={accionCorreo} className="space-y-3">
      <label className="label" htmlFor="email">Correo electrónico</label>
      <input id="email" name="email" type="email" autoComplete="email" className="input" placeholder="nombre@sre.gob.mx" required autoFocus />
      {estadoCorreo.error && <p className="text-sm text-bad">{estadoCorreo.error}</p>}
      <button className="btn btn-primary w-full justify-center" disabled={enviando}>
        {enviando ? "Enviando…" : "Enviarme un código"}
      </button>
      <p className="text-xs text-ink-3">Solo pueden entrar los correos autorizados por la administración del CRM.</p>
    </form>
  );
}
