"use client";
import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { crearInteresDesdeComunicacion, descartarRevision, moverComunicacion } from "@/app/(crm)/revisar/acciones";
import type { Revision } from "@/lib/revision";

const TIPO_CORTO: Record<Revision["tipo"], string> = {
  otra_empresa: "¿Otra empresa?",
  notice_duplicado: "Duplicado",
  remitente_jde: "Dirección",
  aterrizada_sin_monto: "Sin monto",
  aterrizada_sin_fecha: "Sin fecha",
  fecha_futura: "Fecha",
  posible_duplicado: "¿Duplicado?",
  pde_en_espera: "PDE",
  ia: "IA",
};

export function Revisiones({
  revisiones,
  intereses,
  puedeEditar,
  enFicha = false,
}: {
  revisiones: Revision[];
  intereses: { id: string; nombre: string }[];
  puedeEditar: boolean;
  enFicha?: boolean;
}) {
  if (!revisiones.length) return null;
  return (
    <ul className={clsx("space-y-2", enFicha && "")}>
      {revisiones.map((r) => (
        <Fila key={r.clave} r={r} intereses={intereses} puedeEditar={puedeEditar} enFicha={enFicha} />
      ))}
    </ul>
  );
}

function Fila({ r, intereses, puedeEditar, enFicha }: { r: Revision; intereses: { id: string; nombre: string }[]; puedeEditar: boolean; enFicha: boolean }) {
  const router = useRouter();
  const [pendiente, start] = useTransition();
  const [modo, setModo] = useState<null | "mover" | "crear">(null);
  const [destino, setDestino] = useState("");
  const [nombre, setNombre] = useState(r.sugerencia?.empresa ?? "");
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const puedeMover = !!r.noticeId && !!r.interestId && (r.tipo === "otra_empresa" || r.tipo === "ia");

  const correr = (fn: () => Promise<{ error?: string; ok?: boolean; interestId?: string }>, msg: string, ir = false) =>
    start(async () => {
      const x = await fn();
      if (x.error) return setError(x.error);
      setError(null);
      setHecho(msg);
      if (ir && x.interestId && enFicha) router.push(`/intereses/${x.interestId}`);
      else router.refresh();
    });

  if (hecho) return <li className="rounded-lg border border-line p-3 text-[13px] text-good">✓ {hecho}</li>;
  return (
    <li className={clsx("rounded-lg border p-3 text-[13px]", r.tipo === "otra_empresa" || r.tipo === "ia" ? "border-warn/50 bg-warn-soft/40" : "border-line")}>
      <div className="flex flex-wrap items-start gap-2">
        <span className={clsx("chip shrink-0", r.tipo === "otra_empresa" || r.tipo === "ia" ? "!bg-warn-soft !text-warn" : "")}>⚠ {TIPO_CORTO[r.tipo]}</span>
        <div className="flex-1 min-w-[16rem]">
          <div className="font-semibold">{r.titulo}</div>
          {r.detalle && <p className="text-ink-2 text-[12.5px] line-clamp-3 mt-0.5">{r.detalle}</p>}
          {!enFicha && r.interestId && (
            <Link href={`/intereses/${r.interestId}`} className="text-[12px] text-accent hover:underline">
              Abrir ficha de «{r.interesNombre}»
            </Link>
          )}
        </div>
      </div>
      {puedeEditar && (
        <div className="flex flex-wrap items-center gap-2 mt-2">
          {puedeMover && r.sugerencia?.interestId && (
            <button className="btn btn-sm btn-primary" disabled={pendiente} onClick={() => correr(() => moverComunicacion(r, r.sugerencia!.interestId!), `Se movió a «${r.sugerencia!.nombre}»`, true)}>
              Mover a «{r.sugerencia.nombre}»
            </button>
          )}
          {puedeMover && <button className="btn btn-sm" disabled={pendiente} onClick={() => setModo(modo === "mover" ? null : "mover")}>Mover a otro interés…</button>}
          {puedeMover && <button className="btn btn-sm" disabled={pendiente} onClick={() => setModo(modo === "crear" ? null : "crear")}>Crear interés nuevo</button>}
          {r.tipo === "posible_duplicado" && r.sugerencia?.interestId && (
            <Link className="btn btn-sm" href={`/intereses/${r.interestId}#consolidar`}>Revisar y consolidar</Link>
          )}
          <button className="btn btn-sm ml-auto" disabled={pendiente} onClick={() => correr(() => descartarRevision(r), "Marcado como correcto; no volverá a aparecer")} title="No es un error; no volverá a aparecer">
            Está bien
          </button>
        </div>
      )}
      {modo === "mover" && (
        <div className="flex flex-wrap gap-2 mt-2">
          <input className="input !w-72" list={`ints-${r.clave}`} placeholder="Escribe el nombre del interés…" value={destino} onChange={(e) => setDestino(e.target.value)} />
          <datalist id={`ints-${r.clave}`}>{intereses.filter((i) => i.id !== r.interestId).map((i) => <option key={i.id} value={i.nombre} />)}</datalist>
          <button
            className="btn btn-sm btn-primary"
            disabled={pendiente}
            onClick={() => {
              const i = intereses.find((x) => x.nombre === destino);
              if (!i) return setError("Elige un interés de la lista.");
              correr(() => moverComunicacion(r, i.id), `Se movió a «${i.nombre}»`, true);
            }}
          >
            Mover
          </button>
        </div>
      )}
      {modo === "crear" && (
        <div className="flex flex-wrap gap-2 mt-2">
          <input className="input !w-72" placeholder="Nombre de la empresa" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          <button className="btn btn-sm btn-primary" disabled={pendiente} onClick={() => correr(() => crearInteresDesdeComunicacion(r, nombre), `Se creó «${nombre}» con esta comunicación`, true)}>
            Crear y mover
          </button>
        </div>
      )}
      {error && <p className="text-bad text-[12px] mt-1">{error}</p>}
    </li>
  );
}
