"use client";
import clsx from "clsx";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Barras, Columnas, type Barra } from "@/components/Barras";
import { colorEtapa, EtapaChip, SaludChip } from "@/components/Chips";
import { diasEntre, fechaCorta, hoyISO, mdd, plural } from "@/lib/formato";
import { puntaje, turno, UMBRALES, type Pesos } from "@/lib/reglas";
import { ETAPAS, HITO_NOMBRE, HITOS, type Hito, type InterestSummary } from "@/lib/tipos";
import { enMonto, enPDE, enUniverso, montoDe, tieneMonto, UNIVERSOS, type FiltroMonto, type FiltroPDE, type Universo } from "@/lib/universo";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function Kpi({ titulo, valor, nota, href, activo, onClick }: { titulo: string; valor: string; nota?: React.ReactNode; href?: string; activo?: boolean; onClick?: () => void }) {
  const c = (
    <div className={clsx("card p-4 h-full transition-colors text-left w-full", activo ? "!border-accent" : "hover:border-ink-3")}>
      <div className="text-[12px] font-semibold text-ink-2">{titulo}</div>
      <div className="text-[26px] font-bold num mt-1 leading-none">{valor}</div>
      {nota && <div className="text-[12px] text-ink-3 mt-1.5">{nota}</div>}
    </div>
  );
  if (onClick) return <button onClick={onClick} className="block w-full">{c}</button>;
  return href ? <Link href={href}>{c}</Link> : c;
}

export type LogroTablero = { noticeId: string; fecha: string | null; hito: Hito; remitente: string | null; interestId: string };

export function Tablero({ intereses, pesos, logros }: { intereses: InterestSummary[]; pesos: Pesos; logros: LogroTablero[] }) {
  const [periodo, setPeriodo] = useState(90);
  const [universo, setUniverso] = useState<Universo>("todo");
  const [pde, setPde] = useState<FiltroPDE>("");
  const [conMonto, setConMonto] = useState<FiltroMonto>("");
  const [sector, setSector] = useState("");
  const [rme, setRme] = useState("");
  const [incluirInactivos, setIncluirInactivos] = useState(false);
  const [medida, setMedida] = useState<"conteo" | "monto">("monto");

  const sectores = useMemo(() => [...new Set(intereses.flatMap((i) => (i.sector ?? "").split(",").map((s) => s.trim())).filter(Boolean))].sort(), [intereses]);
  const rmes = useMemo(() => [...new Set(intereses.map((i) => i.rme_nombre).filter(Boolean) as string[])].sort(), [intereses]);

  // Filtros comunes (sector, RME, PDE) — antes del universo, para que los indicadores respondan a ellos
  const base = intereses.filter((i) => (!sector || (i.sector ?? "").includes(sector)) && (!rme || i.rme_nombre === rme) && enPDE(i, pde) && enMonto(i, conMonto));
  const sinMonto = (xs: InterestSummary[]) => xs.filter((i) => !tieneMonto(i)).length;
  const suma = (xs: InterestSummary[]) => xs.reduce((s, i) => s + montoDe(i), 0);

  const seguimiento = base.filter((i) => enUniverso(i, "seguimiento"));
  const reportados = base.filter((i) => enUniverso(i, "intereses"));
  const aterrizadas = base.filter((i) => enUniverso(i, "aterrizadas"));
  const aterrInteres = base.filter((i) => enUniverso(i, "aterrizadas_interes"));
  const aterrDirectas = base.filter((i) => enUniverso(i, "aterrizadas_directas"));
  const conversion = reportados.length ? Math.round((aterrInteres.length / reportados.length) * 100) : 0;

  const universoActual = base.filter((i) => enUniverso(i, universo) && (incluirInactivos || universo === "todo" || i.estatus === "activo" || i.etapa === "aterrizado"));
  const nosTocaTodos = seguimiento.filter((i) => turno(i) === "jde");
  const nosToca = nosTocaTodos.filter((i) => (i.dias_sin_novedad ?? 0) <= UMBRALES.responderMax).length;
  const frios = seguimiento.filter((i) => (i.dias_sin_novedad ?? 0) > UMBRALES.dormidoDias);

  const idsBase = new Set(base.map((i) => i.id));
  const nombrePorId = new Map(intereses.map((i) => [i.id, i.nombre]));
  const hoy = hoyISO();
  const logrosPeriodo = logros.filter((l) => idsBase.has(l.interestId) && l.fecha && diasEntre(l.fecha, hoy) <= periodo);
  const porHito: Barra[] = HITOS.map((h) => ({ clave: h.id, etiqueta: h.nombre, valor: logrosPeriodo.filter((l) => l.hito === h.id).length, texto: "", detalle: h.ayuda }))
    .map((b) => ({ ...b, texto: String(b.valor) }))
    .filter((b) => b.valor > 0);
  const interesesConLogro = new Set(logrosPeriodo.map((l) => l.interestId)).size;

  const fmt = (n: number, monto: number) => (medida === "conteo" ? String(n) : mdd(monto, "$0"));
  const q = new URLSearchParams();
  if (sector) q.set("sector", sector);
  if (rme) q.set("rme", rme);
  if (pde) q.set("pde", pde);
  if (conMonto) q.set("monto", conMonto);
  q.set("universo", universo);

  const embudo: Barra[] = ETAPAS.map((e) => {
    const xs = universoActual.filter((i) => i.etapa === e.id);
    const monto = suma(xs);
    const p = new URLSearchParams(q);
    p.set("etapa", e.id);
    return {
      clave: e.id,
      etiqueta: e.nombre,
      valor: medida === "conteo" ? xs.length : monto,
      texto: medida === "monto" && sinMonto(xs) ? `${fmt(xs.length, monto)} · ${sinMonto(xs)} sin monto` : fmt(xs.length, monto),
      color: colorEtapa(e.id),
      detalle: `${plural(xs.length, "registro", "registros")} (${sinMonto(xs)} sin monto identificado) · ${mdd(monto, "$0")} — ${e.descripcion}`,
      href: `/intereses?${p}`,
    };
  });

  const agrupa = (clave: (i: InterestSummary) => string[], top = 10): Barra[] => {
    const m = new Map<string, { n: number; monto: number }>();
    for (const i of universoActual)
      for (const k of clave(i)) {
        const v = m.get(k) ?? { n: 0, monto: 0 };
        v.n++;
        v.monto += montoDe(i);
        m.set(k, v);
      }
    return [...m.entries()]
      .map(([k, v]) => ({ clave: k, etiqueta: k, valor: medida === "conteo" ? v.n : v.monto, texto: fmt(v.n, v.monto), detalle: `${plural(v.n, "registro", "registros")} · ${mdd(v.monto, "$0")}` }))
      .filter((b) => b.valor > 0)
      .sort((a, b) => b.valor - a.valor)
      .slice(0, top);
  };
  const porSector = agrupa((i) => (i.sector ? i.sector.split(",").map((s) => s.trim()) : ["Sin sector"])).map((b) => ({ ...b, href: `/intereses?universo=${universo}&sector=${encodeURIComponent(b.clave)}` }));
  const porRme = agrupa((i) => [i.rme_nombre ?? "Sin RME"]).map((b) => ({ ...b, href: `/intereses?universo=${universo}&rme=${encodeURIComponent(b.clave)}` }));
  const porPais = agrupa((i) => [i.pais ?? "Sin país"]);

  const porMes: Barra[] = (() => {
    const hoy = new Date();
    const out: Barra[] = [];
    for (let k = 11; k >= 0; k--) {
      const d = new Date(hoy.getFullYear(), hoy.getMonth() - k, 1);
      const clave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const n = universoActual.filter((i) => (i.fecha_inicio ?? "").startsWith(clave)).length;
      out.push({ clave, etiqueta: `${MESES[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`, valor: n, texto: plural(n, "registro nuevo", "registros nuevos") });
    }
    return out;
  })();

  const grandesFrios = seguimiento
    .filter((i) => (i.dias_sin_novedad ?? 0) > UMBRALES.tocarBaseDias && (i.monto_usd ?? 0) > 0)
    .sort((a, b) => (b.monto_usd ?? 0) - (a.monto_usd ?? 0))
    .slice(0, 8);
  const top = [...seguimiento].sort((a, b) => puntaje(b, pesos).total - puntaje(a, pesos).total).slice(0, 8);
  const ultimasAterrizadas = [...aterrizadas].sort((a, b) => montoDe(b) - montoDe(a)).slice(0, 8);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold">Tablero</h1>
          <p className="text-ink-2 text-sm">Intereses de inversión e inversiones aterrizadas.</p>
        </div>
        <div className="flex flex-wrap gap-2 ml-auto items-center">
          <select className="select !w-auto" value={pde} onChange={(e) => setPde(e.target.value as FiltroPDE)} aria-label="PDE">
            <option value="">PDE: todos</option>
            <option value="aprobado">Registrados en el PDE</option>
            <option value="no_aprobado">No registrados en el PDE</option>
          </select>
          <select className="select !w-auto" value={conMonto} onChange={(e) => setConMonto(e.target.value as FiltroMonto)} aria-label="Monto">
            <option value="">Con y sin monto</option>
            <option value="con">Solo con monto identificado</option>
            <option value="sin">Solo sin monto identificado</option>
          </select>
          <select className="select !w-auto max-w-48" value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Sector">
            <option value="">Todos los sectores</option>
            {sectores.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select className="select !w-auto max-w-48" value={rme} onChange={(e) => setRme(e.target.value)} aria-label="Representación">
            <option value="">Todas las RMEs</option>
            {rmes.map((s) => <option key={s}>{s}</option>)}
          </select>
          <div className="inline-flex rounded-lg border border-line overflow-hidden" role="group" aria-label="Medida">
            {(["monto", "conteo"] as const).map((m) => (
              <button key={m} onClick={() => setMedida(m)} className={`px-3 py-1.5 text-[13px] font-semibold ${medida === m ? "bg-accent text-accent-text" : "bg-surface text-ink-2"}`}>
                {m === "conteo" ? "Número" : "Monto"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Respuestas rápidas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi
          titulo="Intereses activos (aún sin aterrizar)"
          valor={mdd(suma(seguimiento), "$0")}
          nota={<>{plural(seguimiento.length, "interés", "intereses")} · <b className="text-warn">{sinMonto(seguimiento)} sin monto identificado</b> (no suman)</>}
          onClick={() => setUniverso("seguimiento")}
          activo={universo === "seguimiento"}
        />
        <Kpi
          titulo="Toda la inversión aterrizada"
          valor={mdd(suma(aterrizadas), "$0")}
          nota={<>{plural(aterrizadas.length, "inversión", "inversiones")}{sinMonto(aterrizadas) ? <> · <b className="text-warn">{sinMonto(aterrizadas)} sin monto</b></> : null}</>}
          onClick={() => setUniverso("aterrizadas")}
          activo={universo === "aterrizadas"}
        />
        <Kpi
          titulo="Aterrizada que empezó como interés"
          valor={mdd(suma(aterrInteres), "$0")}
          nota={<>{plural(aterrInteres.length, "interés", "intereses")} · {conversion}% de los {reportados.length} intereses reportados ya aterrizó</>}
          onClick={() => setUniverso("aterrizadas_interes")}
          activo={universo === "aterrizadas_interes"}
        />
        <Kpi
          titulo="Aterrizada sin interés previo"
          valor={mdd(suma(aterrDirectas), "$0")}
          nota={`${plural(aterrDirectas.length, "inversión", "inversiones")} que se reportaron ya concretadas`}
          onClick={() => setUniverso("aterrizadas_directas")}
          activo={universo === "aterrizadas_directas"}
        />
      </div>

      <div className="card p-3 flex flex-wrap items-center gap-2">
        <span className="text-[12.5px] font-semibold text-ink-2 mr-1">Ver:</span>
        {UNIVERSOS.map((u) => (
          <button key={u.id} title={u.ayuda} onClick={() => setUniverso(u.id)} className={clsx("btn btn-sm", universo === u.id && "!bg-accent !text-accent-text !border-accent")}>
            {u.nombre}
          </button>
        ))}
        {universo !== "todo" && universo !== "aterrizadas" && universo !== "aterrizadas_interes" && universo !== "aterrizadas_directas" && (
          <label className="text-[12.5px] text-ink-2 inline-flex items-center gap-1.5 ml-auto">
            <input type="checkbox" checked={incluirInactivos} onChange={(e) => setIncluirInactivos(e.target.checked)} /> Incluir dormidos y descartados
          </label>
        )}
        <span className="text-[12.5px] text-ink-3 w-full">
          {UNIVERSOS.find((u) => u.id === universo)?.ayuda} · <b className="text-ink">{plural(universoActual.length, "registro", "registros")}</b> · <b className="text-ink">{mdd(suma(universoActual), "$0")}</b>
          {sinMonto(universoActual) > 0 && (
            <>
              {" "}· <a className="text-warn underline" href={`/intereses?universo=${universo}&monto=sin`}>{sinMonto(universoActual)} sin monto identificado</a> (no se suman)
            </>
          )}
        </span>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className="card p-4">
          <h2 className="font-bold">Investor journey</h2>
          <p className="text-[12px] text-ink-3 mb-3">{medida === "conteo" ? "Número de registros" : "Monto (USD; para aterrizadas, el monto aterrizado)"} por etapa · pasa el cursor para ver la definición · clic para ver la lista</p>
          <Barras datos={embudo} titulo="Investor journey" alto={26} />
          <div className="grid grid-cols-2 gap-3 mt-4 text-[12.5px]">
            <Link href="/semana" className="rounded-lg bg-info-soft text-info p-2.5 hover:underline">
              <b className="num">{nosToca}</b> intereses esperan respuesta de la JDE (últimos {UMBRALES.responderMax} días)
            </Link>
            <Link href="/intereses?salud=frio" className="rounded-lg bg-warn-soft text-warn p-2.5 hover:underline">
              <b className="num">{frios.length}</b> intereses fríos (+{UMBRALES.dormidoDias} días) · {mdd(suma(frios), "$0")} en riesgo
            </Link>
          </div>
        </section>
        {universo.startsWith("aterrizadas") ? (
          <section className="card p-4">
            <h2 className="font-bold">Inversiones aterrizadas más grandes</h2>
            <p className="text-[12px] text-ink-3 mb-3">Por monto aterrizado</p>
            <ul className="divide-y divide-line">
              {ultimasAterrizadas.filter((i) => enUniverso(i, universo)).map((i) => (
                <li key={i.id} className="py-2 flex items-center gap-2">
                  <Link href={`/intereses/${i.id}`} className="font-semibold hover:underline truncate flex-1">{i.nombre}</Link>
                  <span className="text-[12px] text-ink-3 truncate max-w-[28%]">{i.origen_registro === "aterrizaje" ? "Reportada directo" : "De un interés"}</span>
                  <span className="num text-[12.5px] w-20 text-right font-semibold">{mdd(montoDe(i))}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <section className="card p-4">
            <h2 className="font-bold">Prioridades de seguimiento</h2>
            <p className="text-[12px] text-ink-3 mb-3">
              Puntaje con datos objetivos (monto, etapa y señales) · <Link href="/prioridad" className="text-accent hover:underline">¿cómo se calcula?</Link>
            </p>
            <ul className="divide-y divide-line">
              {top.map((i) => (
                <li key={i.id} className="py-2 flex items-center gap-2">
                  <span className="num font-bold w-8 text-right text-accent">{puntaje(i, pesos).total}</span>
                  <Link href={`/intereses/${i.id}`} className="font-semibold hover:underline truncate flex-1">{i.nombre}</Link>
                  <EtapaChip etapa={i.etapa} />
                  <span className="num text-[12.5px] w-20 text-right">{mdd(i.monto_usd, "Sin monto")}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="card p-4">
          <h2 className="font-bold">Por sector</h2>
          <p className="text-[12px] text-ink-3 mb-3">Los 10 principales · un registro multisectorial cuenta en cada sector</p>
          <Barras datos={porSector} titulo="Por sector" />
        </section>
        <section className="card p-4">
          <h2 className="font-bold">Por representación</h2>
          <p className="text-[12px] text-ink-3 mb-3">Las 10 RMEs con más {medida === "conteo" ? "registros" : "monto"}</p>
          <Barras datos={porRme} titulo="Por RME" />
        </section>
        <section className="card p-4">
          <h2 className="font-bold">Por país de origen</h2>
          <p className="text-[12px] text-ink-3 mb-3">Los 10 principales</p>
          <Barras datos={porPais} titulo="Por país" />
        </section>
        <section className="card p-4">
          <h2 className="font-bold">Registros nuevos por mes</h2>
          <p className="text-[12px] text-ink-3 mb-3">Fecha del notice inicial (o del aterrizaje) · últimos 12 meses</p>
          <Columnas datos={porMes} titulo="Registros nuevos por mes" />
        </section>
        <section className="card p-4 lg:col-span-2">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="font-bold">Logros del acompañamiento</h2>
            <select className="bg-transparent underline cursor-pointer text-[12px] text-ink-3" value={periodo} onChange={(e) => setPeriodo(Number(e.target.value))} aria-label="Periodo">
              <option value={30}>últimos 30 días</option>
              <option value={90}>últimos 90 días</option>
              <option value={365}>últimos 12 meses</option>
            </select>
          </div>
          <p className="text-[12px] text-ink-3 mb-3">
            {plural(logrosPeriodo.length, "logro", "logros")} en {plural(interesesConLogro, "interés", "intereses")}: contactos, reuniones, visitas, propuestas y decisiones derivadas de las gestiones de la JDE
          </p>
          <div className="grid md:grid-cols-2 gap-4">
            <Barras datos={porHito} titulo="Logros por tipo" vacio="Sin logros registrados en el periodo." />
            <ul className="divide-y divide-line text-[12.5px]">
              {logrosPeriodo.slice(0, 8).map((l) => (
                <li key={`${l.noticeId}-${l.interestId}`} className="py-1.5 flex gap-2">
                  <span className="text-ink-3 w-20 shrink-0">{fechaCorta(l.fecha)}</span>
                  <span className="min-w-0">
                    <Link href={`/intereses/${l.interestId}`} className="font-semibold hover:underline">{nombrePorId.get(l.interestId) ?? "—"}</Link>
                    <span className="text-good"> · ★ {HITO_NOMBRE[l.hito]}</span>
                    {l.remitente && <span className="text-ink-3"> · {l.remitente}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
        {!universo.startsWith("aterrizadas") && (
          <section className="card p-4 lg:col-span-2">
            <h2 className="font-bold">Montos grandes que se enfrían</h2>
            <p className="text-[12px] text-ink-3 mb-3">Intereses en seguimiento con más de {UMBRALES.tocarBaseDias} días sin novedades</p>
            <ul className="divide-y divide-line">
              {grandesFrios.map((i) => (
                <li key={i.id} className="py-2 flex items-center gap-2">
                  <Link href={`/intereses/${i.id}`} className="font-semibold hover:underline truncate flex-1">{i.nombre}</Link>
                  <span className="text-[12px] text-ink-3 truncate max-w-[30%]">{i.rme_nombre}</span>
                  <SaludChip i={i} />
                  <span className="num text-[12.5px] w-20 text-right font-semibold">{mdd(i.monto_usd)}</span>
                </li>
              ))}
              {!grandesFrios.length && <li className="py-2 text-ink-3">Nada por ahora.</li>}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
