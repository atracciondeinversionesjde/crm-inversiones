"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { auditoriaIA } from "./acciones";

export function Auditoria() {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="ml-auto text-right">
      <button
        className="btn"
        disabled={pendiente}
        onClick={() =>
          start(async () => {
            setMsg(null);
            const r = await auditoriaIA(7);
            if ("error" in r) setMsg(`No se pudo: ${r.error}`);
            else setMsg(r.revisadas ? `Se revisaron ${r.revisadas} comunicaciones; ${r.hallazgos ? `${r.hallazgos} posibles errores nuevos` : "sin errores nuevos"}.` : "No hay comunicaciones registradas en los últimos 7 días.");
            router.refresh();
          })
        }
        title="La IA relee lo registrado en los últimos 7 días y señala lo que no cuadra (unos centavos por revisión)"
      >
        {pendiente ? "Revisando…" : "Auditoría con IA (últimos 7 días)"}
      </button>
      {msg && <p className="text-[12px] text-ink-2 mt-1 max-w-xs">{msg}</p>}
    </div>
  );
}
