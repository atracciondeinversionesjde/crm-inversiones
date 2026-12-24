"use client";
import clsx from "clsx";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Barras, Columnas, type Barra } from "@/components/Barras";
import { colorEtapa, EtapaChip, SaludChip } from "@/components/Chips";
import { diasEntre, fechaCorta, hoyISO, mdd, plural } from "@/lib/formato";
import { puntaje, turno, UMBRALES, type Pesos } from "@/lib/reglas";
import { ETAPAS, HITO_NOMBRE, HITOS, RECONOCIMIENTOS, type Hito, type InterestSummary, type Reconocimiento } from "@/lib/tipos";
import { FiltrosPortafolio } from "@/components/FiltrosPortafolio";
import { describirFiltros, enFiltros, enMonto, montoDe, ORIGENES, paramsDeFiltros, reconocimientoDe, SIN_FILTROS, tieneMonto, type FiltroMonto, type Filtros } from "@/lib/universo";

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

export function Tablero({ intereses, pesos, logros, porRevisar = 0 }: { intereses: InterestSummary[]; pesos: Pesos; logros: LogroTablero[]; porRevisar?: number }) {
  const [periodo, setPeriodo] = useState(90);
  const [f, setF] = useState<Filtros>(SIN_FILTROS);
  const [conMonto, setConMonto] = useState<FiltroMonto>("");
  const [sector, setSector] = useState("");
  const [rme, setRme] = useState("");
  const [medida, setMedida] = useState<"conteo" | "monto">("monto");

  const sectores = useMemo(() => [...new Set(intereses.flatMap((i) => (i.sector ?? "").split(",").map((s) => s.trim())).filter(Boolean))].sort(), [intereses]);
  const rmes = useMemo(() => [...new Set(intereses.map((i) => i.rme_nombre).filter(Boolean) as string[])].sort(), [intereses]);

  // Contexto (sector, RME, monto): lo respetan todos los indicadores
  const contexto = intereses.filter((i) => (!sector || (i.sector ?? "").includes(sector)) && (!rme || i.rme_nombre === rme) && enMonto(i, conMonto));
  // Base de las tarjetas: contexto + origen + PDE; cada tarjeta fija la situación y el reconocimiento
  const base = contexto.filter((i) => enFiltros(i, { origen: f.origen, pde: f.pde }));
  const sinMonto = (xs: InterestSummary[]) => xs.filter((i) => !tieneMonto(i)).length;
  const suma = (xs: InterestSummary[]) => xs.reduce((s, i) => s + montoDe(i), 0);

  const seguimiento = base.filter((i) => enFiltros(i, { situacion: "seguimiento" }));
  const aterrizadas = base.filter((i) => enFiltros(i, { situacion: "aterrizada" }));
  const aterrRegistradas = aterrizadas.filter((i) => reconocimientoDe(i) === "registrado_pde");
  const aterrPreaprobadas = aterrizadas.filter((i) => reconocimientoDe(i) === "preaprobado");
  const aterrSinRegistro = aterrizadas.filter((i) => enFiltros(i, { reconocimiento: "sin_registro" }));
  const conCartaPendiente = aterrSinRegistro.filter((i) => reconocimientoDe(i) === "carta");
  const rechazadas = aterrSinRegistro.filter((i) => reconocimientoDe(i) === "rechazado");
  // Pendientes de publicación en el PDE (intereses y aterrizadas), para el corte de cada edición
  const preInteres = contexto.filter((i) => i.pipe_registro === "preaprobado" && i.etapa !== "aterrizado").length;
  const preAterr = contexto.filter((i) => i.etapa === "aterrizado" && reconocimientoDe(i) === "preaprobado").length;
  // Conversión: de lo reportado como interés (en el contexto y PDE elegidos), cuánto aterrizó
  const reportados = contexto.filter((i) => enFiltros(i, { origen: "interes", pde: f.pde }));
  const conversion = reportados.length ? Math.round((reportados.filter((i) => i.etapa === "aterrizado").length / reportados.length) * 100) : 0;
  const elegir = (g: Partial<Filtros>) => setF({ ...f, situacion: "", reconocimiento: "", ...g });
  const esActivo = (g: Partial<Filtros>) => (g.situacion ?? "") === f.situacion && (g.reconocimiento ?? "") === f.reconocimiento;

  // Matriz de lo aterrizado: origen × reconocimiento (respeta contexto y PDE, no el origen)
  const matrizBase = contexto.filter((i) => enFiltros(i, { pde: f.pde, situacion: "aterrizada" }));
  const celda = (origen: string | null, rec: Reconocimiento | null) => {
    const xs = matrizBase.filter((i) => (!origen || i.origen_registro === origen) && (!rec || reconocimientoDe(i) === rec));
    return { n: xs.length, monto: suma(xs), sinMonto: sinMonto(xs) };
  };

  const universoActual = base.filter((i) => enFiltros(i, { situacion: f.situacion, reconocimiento: f.reconocimiento }));
  const verAterrizadas = f.situacion === "aterrizada" || !!f.reconocimiento;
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
  if (conMonto) q.set("monto", conMonto);
  paramsDeFiltros(f, q);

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
  const porSector = agrupa((i) => (i.sector ? i.sector.split(",").map((s) => s.trim()) : ["Sin sector"])).map((b) => ({ ...b, href: `/intereses?${paramsDeFiltros(f)}&sector=${encodeURIComponent(b.clave)}` }));
  const porRme = agrupa((i) => [i.rme_nombre ?? "Sin RME"]).map((b) => ({ ...b, href: `/intereses?${paramsDeFiltros(f)}&rme=${encodeURIComponent(b.clave)}` }));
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
  const ultimasAterrizadas = [...universoActual].filter((i) => i.etapa === "aterrizado").sort((a, b) => montoDe(b) - montoDe(a)).slice(0, 8);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold">Tablero</h1>
          <p className="text-ink-2 text-sm">Intereses de inversión e inversiones aterrizadas.</p>
          {preInteres + preAterr > 0 && (
            <Link href="/pde" className="inline-block mt-1 mr-2 chip hover:underline" title="Pre-aprobados que esperan salir publicados en el PDE">
              PDE: {preInteres ? plural(preInteres, "interés pre-aprobado", "intereses pre-aprobados") : ""}{preInteres && preAterr ? " y " : ""}{preAterr ? plural(preAterr, "aterrizada pre-aprobada", "aterrizadas pre-aprobadas") : ""} en espera de publicación
            </Link>
          )}
          {porRevisar > 0 && (
            <Link href="/revisar" className="inline-block mt-1 chip !bg-warn-soft !text-warn hover:underline">
              ⚠ {plural(porRevisar, "posible error", "posibles errores")} de registro por revisar
            </Link>
          )}
        </div>
        <div className="flex flex-wrap gap-2 ml-auto items-center">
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

      <div className="card p-3 space-y-2">
        <FiltrosPortafolio f={f} on={setF} />
        <p className="text-[12.5px] text-ink-3">
          <b className="text-ink">{describirFiltros(f)}</b> · {plural(universoActual.length, "registro", "registros")} · <b className="text-ink">{mdd(suma(universoActual), "$0")}</b>
          {sinMonto(universoActual) > 0 && (
            <>
              {" "}· <a className="text-warn underline" href={`/intereses?${paramsDeFiltros(f)}&monto=sin`}>{sinMonto(universoActual)} sin monto identificado</a> (no se suman)
            </>
          )}
          {" "}· <Link className="text-accent hover:underline" href={`/intereses?${q}`}>ver la lista</Link>
        </p>
      </div>

      {/* Respuestas rápidas: cada tarjeta es un filtro */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Kpi
          titulo="Portafolio total"
          valor={mdd(suma(base), "$0")}
          nota={<>{plural(base.length, "registro", "registros")} de cualquier situación{sinMonto(base) ? <> · <b className="text-warn">{sinMonto(base)} sin monto</b></> : null}</>}
          onClick={() => elegir({})}
          activo={esActivo({})}
        />
        <Kpi
          titulo="En seguimiento (sin aterrizar)"
          valor={mdd(suma(seguimiento), "$0")}
          nota={<>{plural(seguimiento.length, "interés activo", "intereses activos")} · <b className="text-warn">{sinMonto(seguimiento)} sin monto</b> (no suman)</>}
          onClick={() => elegir({ situacion: "seguimiento" })}
          activo={esActivo({ situacion: "seguimiento" })}
        />
        <Kpi
          titulo="Inversión aterrizada"
          valor={mdd(suma(aterrizadas), "$0")}
          nota={<>{plural(aterrizadas.length, "inversión", "inversiones")} · {conversion}% de lo reportado como interés ya aterrizó</>}
          onClick={() => elegir({ situacion: "aterrizada" })}
          activo={esActivo({ situacion: "aterrizada" })}
        />
        <Kpi
          titulo="Aterrizada registrada en el PDE"
          valor={mdd(suma(aterrRegistradas), "$0")}
          nota={<>{plural(aterrRegistradas.length, "inversión", "inversiones")} con carta y registro{aterrPreaprobadas.length ? <> · <b className="text-accent">+{aterrPreaprobadas.length} pre-aprobadas ({mdd(suma(aterrPreaprobadas), "$0")})</b> en espera</> : null}</>}
          onClick={() => elegir({ situacion: "aterrizada", reconocimiento: "registrado_pde" })}
          activo={esActivo({ situacion: "aterrizada", reconocimiento: "registrado_pde" })}
        />
        <Kpi
          titulo="Aterrizada sin registro en el PDE"
          valor={mdd(suma(aterrSinRegistro), "$0")}
          nota={<><b className="text-good">{conCartaPendiente.length} con carta</b>, falta registrarlas · {aterrSinRegistro.length - conCartaPendiente.length - rechazadas.length} sin carta{rechazadas.length ? <> · <b className="text-bad">{rechazadas.length} rechazadas</b></> : null}</>}
          onClick={() => elegir({ situacion: "aterrizada", reconocimiento: "sin_registro" })}
          activo={esActivo({ situacion: "aterrizada", reconocimiento: "sin_registro" })}
        />
      </div>

      <section className="card p-4">
        <h2 className="font-bold">Inversión aterrizada: origen y reconocimiento</h2>
        <p className="text-[12px] text-ink-3 mb-3">Número de inversiones y monto · clic en una celda para filtrar el tablero · el reconocimiento en el PDE requiere carta de la empresa o de la SEDECO</p>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] min-w-[560px]">
            <thead>
              <tr className="text-left text-[12px] text-ink-2">
                <th className="py-1.5 pr-2 font-semibold"></th>
                {RECONOCIMIENTOS.map((r) => <th key={r.id} className="py-1.5 px-2 font-semibold" title={r.ayuda}>{r.nombre}</th>)}
                <th className="py-1.5 px-2 font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {[...ORIGENES.map((o) => ({ id: o.id as string | null, nombre: o.nombre, ayuda: o.ayuda })), { id: null, nombre: "Total", ayuda: "" }].map((o) => (
                <tr key={o.id ?? "total"} className={clsx("border-t border-line", !o.id && "font-semibold")}>
                  <th className="py-2 pr-2 text-left font-semibold" title={o.ayuda}>{o.nombre}</th>
                  {[...RECONOCIMIENTOS.map((r) => r.id as Reconocimiento | null), null].map((rec) => {
                    const c = celda(o.id, rec);
                    const g: Partial<Filtros> = { origen: (o.id ?? "") as Filtros["origen"], situacion: "aterrizada", reconocimiento: (rec ?? "") as Filtros["reconocimiento"] };
                    const on = f.origen === (g.origen ?? "") && f.situacion === "aterrizada" && f.reconocimiento === (g.reconocimiento ?? "");
                    return (
                      <td key={rec ?? "t"} className="py-1 px-1">
                        <button
                          onClick={() => setF({ ...f, ...g } as Filtros)}
                          className={clsx("w-full text-left rounded-md px-2 py-1.5 hover:bg-surface-2", on && "ring-2 ring-accent", rec === "carta" && c.n > 0 && "bg-good-soft")}
                        >
                          <span className="num font-bold">{mdd(c.monto, "$0")}</span>
                          <span className="block text-[11.5px] text-ink-3">{plural(c.n, "inversión", "inversiones")}{c.sinMonto ? ` · ${c.sinMonto} sin monto` : ""}</span>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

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
        {verAterrizadas ? (
          <section className="card p-4">
            <h2 className="font-bold">Inversiones aterrizadas más grandes</h2>
            <p className="text-[12px] text-ink-3 mb-3">Por monto aterrizado</p>
            <ul className="divide-y divide-line">
              {ultimasAterrizadas.map((i) => (
                <li key={i.id} className="py-2 flex items-center gap-2">
                  <Link href={`/intereses/${i.id}`} className="font-semibold hover:underline truncate flex-1">{i.nombre}</Link>
                  <span className="text-[12px] text-ink-3 truncate max-w-[28%]">{i.origen_registro === "aterrizaje" ? "No reportada como interés" : "Reportada como interés"}</span>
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
        {!verAterrizadas && (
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
