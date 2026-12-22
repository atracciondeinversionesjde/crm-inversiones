import { fechaCorta } from "@/lib/formato";
import { HITO_NOMBRE, HITOS, type Notice } from "@/lib/tipos";

/** Resultados concretos del acompañamiento de la JDE: hitos y actividad entre terceros. */
export function Logros({ notices, gestionesConResultado, gestionesTotal }: { notices: Notice[]; gestionesConResultado: number; gestionesTotal: number }) {
  const hitos = notices.filter((n) => n.hito).sort((a, b) => (a.fecha ?? "").localeCompare(b.fecha ?? ""));
  const terceros = notices.filter((n) => n.direccion === "terceros").length;
  if (!hitos.length && !terceros && !gestionesConResultado) return null;
  const porTipo = HITOS.map((h) => ({ ...h, n: hitos.filter((x) => x.hito === h.id).length })).filter((h) => h.n > 0);
  return (
    <section className="card p-4">
      <h2 className="font-bold">Resultados de la gestión de la JDE</h2>
      <p className="text-[12px] text-ink-3">
        {hitos.length} {hitos.length === 1 ? "logro" : "logros"} · {terceros} {terceros === 1 ? "comunicación" : "comunicaciones"} entre terceros ·{" "}
        {gestionesConResultado} de {gestionesTotal} {gestionesTotal === 1 ? "gestión" : "gestiones"} con resultado
      </p>
      {porTipo.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {porTipo.map((h) => (
            <span key={h.id} className="chip !bg-good-soft !text-good" title={h.ayuda}>
              ★ {h.nombre}{h.n > 1 ? ` (${h.n})` : ""}
            </span>
          ))}
        </div>
      )}
      {hitos.length > 0 && (
        <ol className="mt-3 space-y-1.5 text-[12.5px]">
          {hitos.map((n) => (
            <li key={n.id} className="flex gap-2">
              <span className="text-ink-3 w-20 shrink-0">{fechaCorta(n.fecha)}</span>
              <span>
                <b className="text-good">{HITO_NOMBRE[n.hito!]}</b>
                <span className="text-ink-2"> · {n.remitente ?? "?"} → {n.destinatarios ?? "?"}</span>
                {n.resumen && <span className="block text-ink-3 line-clamp-2">{n.resumen}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
