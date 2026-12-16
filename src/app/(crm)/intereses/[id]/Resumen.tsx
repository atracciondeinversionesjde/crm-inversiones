"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { fechaHora } from "@/lib/formato";
import type { InterestSummary } from "@/lib/tipos";

/** Resumen ejecutivo: qué es, qué se ha hecho y en qué va. Se actualiza solo con cada correo o captura. */
export function Resumen({ interes: i, puedeEditar }: { interes: InterestSummary; puedeEditar: boolean }) {
  const router = useRouter();
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function actualizar() {
    setCargando(true);
    setError(null);
    try {
      const r = await fetch("/api/ia/resumen", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ interestId: i.id }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="mt-3 rounded-lg bg-surface-2 p-3 max-w-4xl">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-[11.5px] font-bold uppercase tracking-wide text-ink-3">Resumen ejecutivo</span>
        {i.resumen_actualizado_at && <span className="text-[11px] text-ink-3">· actualizado {fechaHora(i.resumen_actualizado_at)}</span>}
        {puedeEditar && (
          <button className="ml-auto text-[12px] text-accent hover:underline disabled:opacity-60" onClick={actualizar} disabled={cargando}>
            {cargando ? "Actualizando…" : i.resumen_ejecutivo ? "Actualizar" : "Generar con IA"}
          </button>
        )}
      </div>
      <p className="text-[13.5px] leading-relaxed">
        {i.resumen_ejecutivo ?? i.descripcion_corta ?? <span className="text-ink-3">Sin resumen todavía.</span>}
      </p>
      {error && <p className="text-bad text-[12.5px] mt-1">{error}</p>}
    </div>
  );
}
