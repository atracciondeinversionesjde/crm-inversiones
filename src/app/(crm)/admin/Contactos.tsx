"use client";
import { useState, useTransition } from "react";
import type { Contacto } from "@/lib/tipos";
import { borrarContacto, guardarContacto } from "./acciones";

/** Contactos de una organización (una organización puede tener varios). */
export function ContactosActor({ actorId, contactos }: { actorId: string; contactos: Contacto[] }) {
  const [form, setForm] = useState<Partial<Contacto> | null>(null);
  const [pend, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const guardar = () =>
    form &&
    start(async () => {
      const r = await guardarContacto({
        id: form.id,
        actor_id: actorId,
        nombre: form.nombre ?? "",
        puesto: form.puesto ?? "",
        correo: form.correo ?? "",
        telefono: form.telefono ?? "",
        notas: form.notas ?? "",
      });
      if ("error" in r && r.error) setError(r.error);
      else {
        setError(null);
        setForm(null);
      }
    });
  return (
    <div className="p-3 bg-surface-2 rounded-lg">
      <ul className="space-y-1">
        {contactos.map((c) => (
          <li key={c.id} className="text-[13px] flex gap-2 items-baseline group">
            <span>
              <b>{c.nombre}</b>
              {c.puesto && <span className="chip ml-1.5">{c.puesto}</span>}
              {c.correo && <a href={`mailto:${c.correo}`} className="text-accent ml-1.5 text-[12px] hover:underline">{c.correo}</a>}
              {c.telefono && <span className="text-ink-3 ml-1.5 text-[12px]">{c.telefono}</span>}
              {c.notas && <span className="block text-[12px] text-ink-3">{c.notas}</span>}
            </span>
            <span className="ml-auto opacity-0 group-hover:opacity-100 flex gap-2 text-[11.5px]">
              <button className="text-ink-3 hover:underline" onClick={() => setForm(c)}>Editar</button>
              <button className="text-ink-3 hover:text-bad" onClick={() => confirm(`¿Quitar a ${c.nombre}?`) && start(() => borrarContacto(c.id).then(() => {}))}>Quitar</button>
            </span>
          </li>
        ))}
        {!contactos.length && <li className="text-[12.5px] text-ink-3">Sin contactos todavía.</li>}
      </ul>
      {form ? (
        <div className="mt-2 grid sm:grid-cols-4 gap-2">
          <input className="input" placeholder="Nombre" value={form.nombre ?? ""} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
          <input className="input" placeholder="Puesto (p. ej. Directora de Inversión)" value={form.puesto ?? ""} onChange={(e) => setForm({ ...form, puesto: e.target.value })} />
          <input className="input" placeholder="Correo" value={form.correo ?? ""} onChange={(e) => setForm({ ...form, correo: e.target.value })} />
          <input className="input" placeholder="Teléfono" value={form.telefono ?? ""} onChange={(e) => setForm({ ...form, telefono: e.target.value })} />
          <input className="input sm:col-span-4" placeholder="Notas: qué tipo de comunicaciones se le envían (p. ej. solicitudes de reunión con el secretario; va en copia en canalizaciones a SEDECOs)" value={form.notas ?? ""} onChange={(e) => setForm({ ...form, notas: e.target.value })} />
          <div className="sm:col-span-4 flex gap-2">
            <button className="btn btn-primary btn-sm" disabled={pend || !form.nombre?.trim()} onClick={guardar}>Guardar contacto</button>
            <button className="btn btn-sm" onClick={() => setForm(null)}>Cancelar</button>
            {error && <span className="text-bad text-[12px]">{error}</span>}
          </div>
        </div>
      ) : (
        <button className="btn btn-sm mt-2" onClick={() => setForm({})}>+ Contacto</button>
      )}
    </div>
  );
}
