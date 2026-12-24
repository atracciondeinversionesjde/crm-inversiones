"use client";
import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { mismaEmpresa, palabrasNombre } from "@/lib/empresas";
import { fechaCorta, mdd, plural } from "@/lib/formato";
import { MOTIVOS_RECHAZO_PDE } from "@/lib/tipos";
import { aplicarCorte, type FilaCorte } from "./acciones";

export type Pendiente = {
  id: string;
  via: "interes" | "aterrizada";
  nombre: string;
  ref: string | null;
  rme: string | null;
  monto: number | null;
  desde: string | null;
};

const clave = (p: Pendiente) => `${p.via}|${p.id}`;
const dias = (desde: string | null) => (desde ? Math.max(0, Math.round((Date.now() - new Date(desde).getTime()) / 86400000)) : null);

/** Nombre del interés que aparece en la lista pegada del PDE (o null). */
function enLista(nombre: string, lineas: string[]): string | null {
  if (!palabrasNombre(nombre).length) return null;
  return lineas.find((l) => palabrasNombre(l).length > 0 && mismaEmpresa(nombre, l)) ?? null;
}

export function Corte({ pendientes, ediciones, puedeEditar }: { pendientes: Pendiente[]; ediciones: { nombre: string; registrados: number; rechazados: number; fecha: string }[]; puedeEditar: boolean }) {
  const router = useRouter();
  const [edicion, setEdicion] = useState("");
  const [lista, setLista] = useState("");
  const [res, setRes] = useState<Record<string, FilaCorte["resultado"]>>({});
  const [motivos, setMotivos] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendiente, start] = useTransition();

  const lineas = useMemo(() => lista.split(/\r?\n|;|\t/).map((l) => l.trim()).filter((l) => l.length >= 3), [lista]);
  const coincidencias = useMemo(() => Object.fromEntries(pendientes.map((p) => [clave(p), lineas.length ? enLista(p.nombre, lineas) : null])), [pendientes, lineas]);

  function marcarCoincidencias() {
    setRes((r) => {
      const n = { ...r };
      for (const p of pendientes) if (coincidencias[clave(p)]) n[clave(p)] = "publicado";
      return n;
    });
  }

  const filas = pendientes.map((p) => ({ id: p.id, via: p.via, resultado: res[clave(p)] ?? "pendiente", motivo: motivos[clave(p)] }) as FilaCorte);
  const nPub = filas.filter((f) => f.resultado === "publicado").length;
  const nRech = filas.filter((f) => f.resultado === "rechazado").length;

  const grupos: { via: Pendiente["via"]; titulo: string; xs: Pendiente[] }[] = [
    { via: "interes", titulo: "Intereses de inversión pre-aprobados", xs: pendientes.filter((p) => p.via === "interes") },
    { via: "aterrizada", titulo: "Inversiones aterrizadas pre-aprobadas", xs: pendientes.filter((p) => p.via === "aterrizada") },
  ];

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold">Corte del PDE</h1>
        <p className="text-ink-2 text-sm">
          Cuando se publique una edición del PDE, marca qué salió publicado de lo pre-aprobado: pasa a «Registrado en el PDE». Lo rechazado se anota con su motivo y lo demás sigue en espera para la siguiente edición.
        </p>
      </div>

      {puedeEditar && pendientes.length > 0 && (
        <section className="card p-4 space-y-3">
          <div className="grid md:grid-cols-[260px_1fr] gap-3">
            <div>
              <label className="label">Edición del PDE</label>
              <input className="input" placeholder="p. ej. PDE ene–feb 2027" value={edicion} onChange={(e) => setEdicion(e.target.value)} />
            </div>
            <div>
              <label className="label">Lista publicada (opcional): pega los nombres de las empresas del PDE, una por renglón</label>
              <textarea className="input min-h-20" value={lista} onChange={(e) => setLista(e.target.value)} placeholder="Copia la columna de empresas del Excel o del PDF del PDE y pégala aquí; el CRM marcará las que encuentre." />
              {lineas.length > 0 && (
                <div className="flex items-center gap-2 mt-1 text-[12px]">
                  <span className="text-ink-3">{plural(Object.values(coincidencias).filter(Boolean).length, "coincidencia", "coincidencias")} con lo pre-aprobado.</span>
                  <button className="btn btn-sm" onClick={marcarCoincidencias}>Marcar como publicadas</button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {grupos.map((g) =>
        g.xs.length ? (
          <section key={g.via} className="card p-4">
            <h2 className="font-bold mb-2">
              {g.titulo} <span className="text-ink-3 font-normal">({g.xs.length})</span>
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-left text-ink-3 text-[12px] border-b border-line">
                    <th className="py-1.5 pr-2 font-semibold">Inversionista</th>
                    <th className="py-1.5 px-2 font-semibold">RME</th>
                    <th className="py-1.5 px-2 font-semibold text-right">Monto</th>
                    <th className="py-1.5 px-2 font-semibold">Pre-aprobado</th>
                    <th className="py-1.5 pl-2 font-semibold">En esta edición</th>
                  </tr>
                </thead>
                <tbody>
                  {g.xs.map((p) => {
                    const k = clave(p);
                    const r = res[k] ?? "pendiente";
                    const d = dias(p.desde);
                    return (
                      <tr key={k} className={clsx("border-b border-line align-top", r === "publicado" && "bg-good-soft/40", r === "rechazado" && "bg-bad-soft/40")}>
                        <td className="py-1.5 pr-2">
                          <Link href={`/intereses/${p.id}`} className="font-semibold hover:underline">{p.nombre}</Link>
                          <div className="text-[12px] text-ink-3">{p.ref}{coincidencias[k] && <span className="text-good"> · en la lista: «{coincidencias[k]}»</span>}</div>
                        </td>
                        <td className="py-1.5 px-2">{p.rme ?? "—"}</td>
                        <td className="py-1.5 px-2 text-right">{p.monto ? mdd(p.monto) : "—"}</td>
                        <td className="py-1.5 px-2 whitespace-nowrap">
                          {p.desde ? fechaCorta(p.desde.slice(0, 10)) : "—"}
                          {d !== null && <div className={clsx("text-[12px]", d > 120 ? "text-warn font-semibold" : "text-ink-3")}>hace {d} días</div>}
                        </td>
                        <td className="py-1.5 pl-2">
                          <div className="flex flex-wrap gap-1">
                            {(["publicado", "pendiente", "rechazado"] as const).map((o) => (
                              <button
                                key={o}
                                disabled={!puedeEditar}
                                onClick={() => setRes((x) => ({ ...x, [k]: o }))}
                                className={clsx("btn btn-sm", r === o && (o === "publicado" ? "btn-primary" : o === "rechazado" ? "!bg-bad !text-white" : "!bg-ink-3/20"))}
                              >
                                {o === "publicado" ? "Salió publicado" : o === "pendiente" ? "Sigue en espera" : "Rechazado"}
                              </button>
                            ))}
                          </div>
                          {r === "rechazado" && (
                            <>
                              <input className="input mt-1" list="motivos-corte" placeholder="Motivo del rechazo" value={motivos[k] ?? ""} onChange={(e) => setMotivos((m) => ({ ...m, [k]: e.target.value }))} />
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : null,
      )}
      <datalist id="motivos-corte">{MOTIVOS_RECHAZO_PDE.map((m) => <option key={m} value={m} />)}</datalist>

      {!pendientes.length && <div className="card p-6 text-center text-ink-2">No hay nada pre-aprobado en espera de publicación.</div>}

      {puedeEditar && pendientes.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="btn btn-primary"
            disabled={pendiente || (!nPub && !nRech)}
            onClick={() =>
              start(async () => {
                const r = await aplicarCorte(edicion, filas);
                if ("error" in r) return setMsg({ ok: false, texto: r.error });
                setMsg({ ok: true, texto: `Corte guardado: ${plural(r.registrados, "registrado", "registrados")} en el PDE y ${plural(r.rechazados, "rechazado", "rechazados")}.` });
                setRes({});
                setMotivos({});
                router.refresh();
              })
            }
          >
            {pendiente ? "Guardando…" : `Guardar corte (${nPub} publicados, ${nRech} rechazados)`}
          </button>
          {msg && <span className={clsx("text-[13px]", msg.ok ? "text-good" : "text-bad")}>{msg.texto}</span>}
        </div>
      )}

      {ediciones.length > 0 && (
        <section className="card p-4">
          <h2 className="font-bold mb-1">Cortes anteriores</h2>
          <ul className="text-[13px] space-y-0.5">
            {ediciones.map((e) => (
              <li key={e.nombre}>
                <b>{e.nombre}</b> <span className="text-ink-3">({fechaCorta(e.fecha.slice(0, 10))})</span> · {plural(e.registrados, "registrado", "registrados")}
                {e.rechazados ? ` · ${plural(e.rechazados, "rechazado", "rechazados")}` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
