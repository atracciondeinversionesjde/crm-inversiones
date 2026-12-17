"use client";
import { Fragment, useMemo, useRef, useState, useTransition } from "react";
import type { Contacto, Miembro } from "@/lib/tipos";
import { ContactosActor } from "./Contactos";
import { actualizarActor, actualizarCC, actualizarMiembro, agregarActor, agregarCorreo, agregarMiembro, quitarCorreo } from "./acciones";

type Actor = { id: string; nombre: string; tipo: string; correo: string | null; region: string | null; prefijo_ref: string | null; pais: string | null; siglas?: string | null };
type CC = { region: string; descripcion: string | null; cc: string[] };

const REGIONES: Record<string, string> = {
  america_norte: "América del Norte",
  europa: "Europa",
  asia_pacifico: "Asia-Pacífico",
  africa_medio_oriente: "África y Medio Oriente",
  america_latina: "América Latina y el Caribe",
};
const TIPOS: Record<string, string> = {
  embajada: "Embajada", consulado: "Consulado", oficina: "Oficina", interno_sre: "Área de la SRE", dependencia_federal: "Dependencia federal",
  gobierno_estatal: "Gobierno estatal / SEDECO", camara_asociacion: "Cámara o asociación", empresa: "Empresa", otro: "Otro",
};
const ROLES = { admin: "Administrador", editor: "Editor", lector: "Solo lectura" };

export function Admin({
  equipo, correos, actores, cc, contactos, sinResumen, yo,
}: {
  equipo: Miembro[]; correos: { email: string; member_id: string }[]; actores: Actor[]; cc: CC[]; contactos: Contacto[]; sinResumen: number; yo: string;
}) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const [resumenes, setResumenes] = useState<string | null>(null);
  const contactosDe = (id: string) => contactos.filter((c) => c.actor_id === id);
  const [pend, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [filtroActor, setFiltroActor] = useState("");
  const formMiembro = useRef<HTMLFormElement>(null);
  const formActor = useRef<HTMLFormElement>(null);

  const run = (f: () => Promise<{ ok?: boolean; error?: string }>, exito = "Guardado.") =>
    start(async () => {
      const r = await f();
      setMsg(r.error ? { ok: false, t: r.error } : { ok: true, t: exito });
    });

  // Busca en la organización (nombre, siglas, correo) y en sus contactos (nombre, correo, puesto y notas, que traen sector y etiquetas), sin importar acentos
  const actoresFiltrados = useMemo(() => {
    const sa = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const f = sa(filtroActor.trim());
    if (!f) return actores;
    return actores.filter((a) =>
      sa(
        `${a.nombre} ${a.siglas ?? ""} ${a.correo ?? ""} ${a.prefijo_ref ?? ""} ${a.pais ?? ""} ${contactos
          .filter((c) => c.actor_id === a.id)
          .map((c) => `${c.nombre} ${c.correo ?? ""} ${c.puesto ?? ""} ${c.notas ?? ""}`)
          .join(" ")}`,
      ).includes(f),
    );
  }, [actores, filtroActor, contactos]);

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold">Administración</h1>
        <p className="text-ink-2 text-sm">Quién tiene acceso al CRM, directorio de actores y reglas de copia de los notices.</p>
      </div>
      {msg && <div className={`rounded-lg p-3 text-[13px] ${msg.ok ? "bg-good-soft text-good" : "bg-bad-soft text-bad"}`}>{msg.t}</div>}

      <section className="card p-4">
        <h2 className="font-bold">Equipo y correos autorizados</h2>
        <p className="text-[12.5px] text-ink-3 mb-3">
          Cada persona puede entrar con varios correos (por ejemplo, el institucional @sre.gob.mx y uno personal de Gmail, Hotmail u Outlook). Solo los correos de esta lista pueden recibir un código de acceso.
        </p>
        <div className="space-y-3">
          {equipo.map((m) => (
            <div key={m.id} className="rounded-lg border border-line p-3">
              <div className="flex flex-wrap items-center gap-2">
                <b>{m.nombre}</b>
                <span className="chip">{m.iniciales}</span>
                {m.cargo && <span className="text-[12.5px] text-ink-3">{m.cargo}</span>}
                {!m.activo && <span className="chip !bg-bad-soft !text-bad">Sin acceso</span>}
                <select className="select !w-auto ml-auto" value={m.rol} disabled={pend} onChange={(e) => run(() => actualizarMiembro(m.id, { rol: e.target.value }))} aria-label="Rol">
                  {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <button className="btn btn-sm" disabled={pend || m.id === yo} onClick={() => run(() => actualizarMiembro(m.id, { activo: !m.activo }))}>
                  {m.activo ? "Quitar acceso" : "Reactivar"}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {correos.filter((c) => c.member_id === m.id).map((c) => (
                  <span key={c.email} className="chip !text-[12.5px]">
                    {c.email}
                    <button className="text-ink-3 hover:text-bad" aria-label={`Quitar ${c.email}`} onClick={() => confirm(`¿Quitar el acceso de ${c.email}?`) && run(() => quitarCorreo(c.email))}>✕</button>
                  </span>
                ))}
                <form
                  className="inline-flex gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = e.currentTarget;
                    const v = (f.elements.namedItem("correo") as HTMLInputElement).value;
                    run(() => agregarCorreo(m.id, v), "Correo autorizado.");
                    f.reset();
                  }}
                >
                  <input name="correo" type="email" className="input !py-0.5 !w-56" placeholder="+ agregar correo" required />
                  <button className="btn btn-sm" disabled={pend}>Agregar</button>
                </form>
              </div>
            </div>
          ))}
        </div>
        <form
          ref={formMiembro}
          className="mt-4 grid sm:grid-cols-[1.4fr_.6fr_1fr_1.4fr_auto_auto] gap-2 items-end"
          action={(fd) => run(async () => { const r = await agregarMiembro(fd); if (!("error" in r)) formMiembro.current?.reset(); return r; }, "Persona agregada.")}
        >
          <div><label className="label">Nombre</label><input name="nombre" className="input" required /></div>
          <div><label className="label">Iniciales</label><input name="iniciales" className="input" required /></div>
          <div><label className="label">Cargo</label><input name="cargo" className="input" /></div>
          <div><label className="label">Correo</label><input name="correo" type="email" className="input" placeholder="nombre@sre.gob.mx" /></div>
          <div>
            <label className="label">Rol</label>
            <select name="rol" className="select" defaultValue="editor">{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </div>
          <button className="btn btn-primary" disabled={pend}>Agregar persona</button>
        </form>
      </section>

      <section className="card p-4">
        <h2 className="font-bold">Copias (CC) por región</h2>
        <p className="text-[12.5px] text-ink-3 mb-3">El generador de notices propone estas copias según la región de la RME. Un destinatario por línea.</p>
        <div className="grid md:grid-cols-2 gap-3">
          {cc.map((r) => (
            <form
              key={r.region}
              onSubmit={(e) => {
                e.preventDefault();
                const v = (e.currentTarget.elements.namedItem("cc") as HTMLTextAreaElement).value;
                run(() => actualizarCC(r.region, v));
              }}
            >
              <label className="label">{REGIONES[r.region] ?? r.region}</label>
              <textarea name="cc" className="textarea text-[12.5px]" rows={3} defaultValue={r.cc.join("\n")} />
              <button className="btn btn-sm mt-1" disabled={pend}>Guardar</button>
            </form>
          ))}
        </div>
      </section>

      <section className="card p-4">
        <div className="flex flex-wrap items-end gap-2 mb-3">
          <div>
            <h2 className="font-bold">Directorio ({actores.length} organizaciones · {contactos.length} contactos)</h2>
            <p className="text-[12.5px] text-ink-3">RMEs, dependencias, SEDECOs y cámaras. Cada organización puede tener varios contactos con su puesto y notas. El correo general se usa en los borradores.</p>
          </div>
          <input className="input !w-64 ml-auto" placeholder="Buscar persona, correo, institución o sector…" value={filtroActor} onChange={(e) => setFiltroActor(e.target.value)} />
        </div>
        <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
          <table className="tabla min-w-[760px]">
            <thead><tr><th>Organización</th><th>Contactos</th><th>Tipo</th><th>Prefijo</th><th>Región</th><th>Correo general</th></tr></thead>
            <tbody>
              {actoresFiltrados.map((a) => (
                <Fragment key={a.id}>
                <tr>
                  <td className="font-semibold text-[13px]">
                    <button className="hover:underline text-left" onClick={() => setAbierto(abierto === a.id ? null : a.id)}>{abierto === a.id ? "▾" : "▸"} {a.nombre}</button>
                    {a.siglas && a.siglas !== a.nombre && <div className="text-[11.5px] font-normal text-ink-3">{a.siglas}</div>}
                  </td>
                  <td>
                    <button className="chip hover:underline" onClick={() => setAbierto(abierto === a.id ? null : a.id)}>{contactosDe(a.id).length}</button>
                  </td>
                  <td className="text-[12.5px]">{TIPOS[a.tipo] ?? a.tipo}</td>
                  <td>
                    <input className="input !py-0.5 !w-20" defaultValue={a.prefijo_ref ?? ""} onBlur={(e) => e.target.value !== (a.prefijo_ref ?? "") && run(() => actualizarActor(a.id, { prefijo_ref: e.target.value.toUpperCase() || null }))} />
                  </td>
                  <td>
                    <select className="select !py-0.5 !w-auto" defaultValue={a.region ?? ""} onChange={(e) => run(() => actualizarActor(a.id, { region: e.target.value || null }))}>
                      <option value="">—</option>
                      {Object.entries(REGIONES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </td>
                  <td>
                    <input className="input !py-0.5" defaultValue={a.correo ?? ""} placeholder="correo@…" onBlur={(e) => e.target.value !== (a.correo ?? "") && run(() => actualizarActor(a.id, { correo: e.target.value.trim() || null }))} />
                  </td>
                </tr>
                {abierto === a.id && (
                  <tr>
                    <td colSpan={6} className="!bg-surface">
                      <ContactosActor actorId={a.id} contactos={contactosDe(a.id)} />
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <form
          ref={formActor}
          className="mt-3 grid sm:grid-cols-[1.5fr_1fr_.6fr_1fr_1.4fr_auto] gap-2 items-end"
          action={(fd) => run(async () => { const r = await agregarActor(fd); if (!("error" in r)) formActor.current?.reset(); return r; }, "Actor agregado.")}
        >
          <div><label className="label">Nombre</label><input name="nombre" className="input" required /></div>
          <div><label className="label">Tipo</label><select name="tipo" className="select">{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="label">Prefijo</label><input name="prefijo_ref" className="input" /></div>
          <div><label className="label">Región</label><select name="region" className="select"><option value="">—</option>{Object.entries(REGIONES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="label">Correo</label><input name="correo" className="input" /></div>
          <button className="btn" disabled={pend}>Agregar</button>
        </form>
      </section>

      <section className="card p-4">
        <h2 className="font-bold">Prioridad</h2>
        <p className="text-[12.5px] text-ink-3">La metodología y los pesos están en su propia página, visible para todo el equipo. Solo un administrador puede cambiar los pesos.</p>
        <a href="/prioridad" className="btn btn-sm mt-2">Abrir «Cómo se prioriza»</a>
      </section>

      <section className="card p-4">
        <h2 className="font-bold">Resúmenes ejecutivos</h2>
        <p className="text-[12.5px] text-ink-3">
          Se actualizan solos cuando entra un correo o una captura. Hay {sinResumen} intereses sin resumen todavía. Generarlos cuesta alrededor de 1 centavo de dólar cada uno.
        </p>
        <button
          className="btn btn-sm mt-2"
          disabled={!sinResumen || !!resumenes}
          onClick={async () => {
            const r = await fetch("/api/ia/resumenes", { method: "POST" });
            const j = await r.json();
            setResumenes(r.ok ? `Generando ${j.pendientes} resúmenes en segundo plano (tarda unos minutos).` : j.error);
          }}
        >
          Generar los {sinResumen} resúmenes faltantes
        </button>
        {resumenes && <p className="text-[12.5px] text-ink-2 mt-1">{resumenes}</p>}
      </section>
    </div>
  );
}
