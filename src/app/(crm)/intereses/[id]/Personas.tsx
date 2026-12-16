"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Persona } from "@/lib/tipos";
import { borrarPersona, guardarPersona } from "./acciones";

/** Quién es quién en este interés: personas de la empresa, la RME, dependencias, SEDECOs… */
export function Personas({ interestId, personas, puedeEditar }: { interestId: string; personas: Persona[]; puedeEditar: boolean }) {
  const router = useRouter();
  const [form, setForm] = useState<Partial<Persona> | null>(null);
  const [pend, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [detectando, setDetectando] = useState(false);

  async function detectar() {
    setDetectando(true);
    setError(null);
    try {
      const r = await fetch("/api/ia/personas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ interestId }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      if (!j.agregadas) setError("No se encontraron personas nuevas en el expediente.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setDetectando(false);
    }
  }

  const guardar = () =>
    form &&
    start(async () => {
      const r = await guardarPersona(interestId, { ...form, nombre: form.nombre ?? "" } as Parameters<typeof guardarPersona>[1]);
      if (r?.error) setError(r.error);
      else {
        setError(null);
        setForm(null);
      }
    });

  // Agrupar por organización
  const grupos = new Map<string, Persona[]>();
  for (const p of personas) {
    const k = p.organizacion || "Sin organización";
    grupos.set(k, [...(grupos.get(k) ?? []), p]);
  }

  return (
    <section className="card p-4">
      <div className="flex items-center gap-2">
        <div>
          <h2 className="font-bold">Personas clave ({personas.length})</h2>
          <p className="text-[12px] text-ink-3">Quién es quién en este interés. Se llena sola con los correos reenviados.</p>
        </div>
        {puedeEditar && (
          <div className="ml-auto flex gap-1">
            <button className="btn btn-sm" onClick={detectar} disabled={detectando} title="Busca personas en todo el expediente con IA">
              {detectando ? "Buscando…" : "Detectar con IA"}
            </button>
            <button className="btn btn-sm" onClick={() => setForm({})}>+ Persona</button>
          </div>
        )}
      </div>

      {form && (
        <div className="mt-3 grid grid-cols-2 gap-2 p-3 rounded-lg bg-surface-2">
          {(
            [
              ["nombre", "Nombre"],
              ["organizacion", "Organización"],
              ["cargo", "Cargo"],
              ["correo", "Correo"],
              ["telefono", "Teléfono"],
              ["notas", "Papel en este interés"],
            ] as const
          ).map(([k, l]) => (
            <div key={k} className={k === "notas" ? "col-span-2" : ""}>
              <label className="label">{l}</label>
              <input className="input" value={(form[k] as string) ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
            </div>
          ))}
          <div className="col-span-2 flex gap-2">
            <button className="btn btn-primary btn-sm" disabled={pend || !form.nombre?.trim()} onClick={guardar}>Guardar</button>
            <button className="btn btn-sm" onClick={() => setForm(null)}>Cancelar</button>
          </div>
        </div>
      )}
      {error && <p className="text-[12.5px] text-warn mt-2">{error}</p>}

      <div className="mt-2 space-y-2">
        {[...grupos].map(([org, xs]) => (
          <div key={org}>
            <div className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-3">{org}</div>
            <ul>
              {xs.map((p) => (
                <li key={p.id} className="text-[13px] py-0.5 flex gap-2 items-baseline group">
                  <span>
                    <b>{p.nombre}</b>
                    {p.cargo && <span className="text-ink-2">, {p.cargo}</span>}
                    {p.correo && <a className="text-accent ml-1.5 text-[12px] hover:underline" href={`mailto:${p.correo}`}>{p.correo}</a>}
                    {p.telefono && <span className="text-ink-3 ml-1.5 text-[12px]">{p.telefono}</span>}
                    {p.notas && <span className="block text-[12px] text-ink-3">{p.notas}</span>}
                  </span>
                  {puedeEditar && (
                    <span className="ml-auto opacity-0 group-hover:opacity-100 flex gap-2 text-[11.5px]">
                      <button className="text-ink-3 hover:underline" onClick={() => setForm(p)}>Editar</button>
                      <button className="text-ink-3 hover:text-bad" onClick={() => confirm(`¿Quitar a ${p.nombre}?`) && start(() => borrarPersona(p.id, interestId).then(() => {}))}>Quitar</button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
        {!personas.length && <p className="text-[13px] text-ink-3">Todavía no hay personas registradas.</p>}
      </div>
    </section>
  );
}
