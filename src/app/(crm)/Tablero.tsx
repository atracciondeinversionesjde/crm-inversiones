"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Barras, Columnas, type Barra } from "@/components/Barras";
import { colorEtapa, EtapaChip, SaludChip } from "@/components/Chips";
import { mdd, plural } from "@/lib/formato";
import { puntaje, turno, UMBRALES } from "@/lib/reglas";
import { ETAPAS, type InterestSummary } from "@/lib/tipos";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function Kpi({ titulo, valor, nota, href }: { titulo: string; valor: string; nota?: string; href?: string }) {
  const c = (
    <div className="card p-4 h-full hover:border-ink-3 transition-colors">
      <div className="text-[12px] font-semibold text-ink-2">{titulo}</div>
      <div className="text-[26px] font-bold num mt-1 leading-none">{valor}</div>
      {nota && <div className="text-[12px] text-ink-3 mt-1.5">{nota}</div>}
    </div>
  );
  return href ? <Link href={href}>{c}</Link> : c;
}

export function Tablero({ intereses }: { intereses: InterestSummary[] }) {
  const [sector, setSector] = useState("");
  const [rme, setRme] = useState("");
  const [incluirInactivos, setIncluirInactivos] = useState(false);
  const [medida, setMedida] = useState<"conteo" | "monto">("conteo");

  const sectores = useMemo(() => [...new Set(intereses.map((i) => i.sector).filter(Boolean) as string[])].sort(), [intereses]);
  const rmes = useMemo(() => [...new Set(intereses.map((i) => i.rme_nombre).filter(Boolean) as string[])].sort(), [intereses]);

  const base = intereses.filter((i) => (!sector || (i.sector ?? "").includes(sector)) && (!rme || i.rme_nombre === rme));
  const vivos = base.filter((i) => i.estatus === "activo");
  const universo = incluirInactivos ? base : vivos;
  const enSeguimiento = vivos.filter((i) => i.etapa !== "concretado" && i.etapa !== "postinversion");
  const materializados = base.filter((i) => i.etapa === "concretado" || i.etapa === "postinversion");
  const montoSeg = enSeguimiento.reduce((s, i) => s + (i.monto_usd ?? 0), 0);
  const montoMat = materializados.reduce((s, i) => s + (i.monto_usd ?? 0), 0);
  const conMonto = enSeguimiento.filter((i) => i.monto_usd).length;
  const nosTocaTodos = vivos.filter((i) => turno(i) === "jde");
  const nosToca = nosTocaTodos.filter((i) => (i.dias_sin_novedad ?? 0) <= UMBRALES.responderMax).length;
  const frios = enSeguimiento.filter((i) => (i.dias_sin_novedad ?? 0) > UMBRALES.dormidoDias);
  const montoFrio = frios.reduce((s, i) => s + (i.monto_usd ?? 0), 0);
  const dormidos = base.filter((i) => i.estatus === "dormido").length;
  const descartados = base.filter((i) => i.estatus === "descartado").length;

  const q = new URLSearchParams();
  if (sector) q.set("sector", sector);
  if (rme) q.set("rme", rme);

  const embudo: Barra[] = ETAPAS.map((e) => {
    const xs = universo.filter((i) => i.etapa === e.id);
    const monto = xs.reduce((s, i) => s + (i.monto_usd ?? 0), 0);
    const conM = xs.filter((i) => i.monto_usd).length;
    const p = new URLSearchParams(q);
    p.set("etapa", e.id);
    return {
      clave: e.id,
      etiqueta: e.nombre,
      valor: medida === "conteo" ? xs.length : monto,
      texto: medida === "conteo" ? String(xs.length) : mdd(monto, "$0"),
      color: colorEtapa(e.id),
      detalle: `${plural(xs.length, "interés", "intereses")} · ${mdd(monto, "$0")} (${conM} con monto)`,
      href: `/intereses?${p}`,
    };
  });

  const agrupa = (clave: (i: InterestSummary) => string[], top = 10): Barra[] => {
    const m = new Map<string, { n: number; monto: number }>();
    for (const i of universo)
      for (const k of clave(i)) {
        const v = m.get(k) ?? { n: 0, monto: 0 };
        v.n++;
        v.monto += i.monto_usd ?? 0;
        m.set(k, v);
      }
    return [...m.entries()]
      .map(([k, v]) => ({
        clave: k,
        etiqueta: k,
        valor: medida === "conteo" ? v.n : v.monto,
        texto: medida === "conteo" ? String(v.n) : mdd(v.monto, "$0"),
        detalle: `${plural(v.n, "interés", "intereses")} · ${mdd(v.monto, "$0")}`,
      }))
      .filter((b) => b.valor > 0)
      .sort((a, b) => b.valor - a.valor)
      .slice(0, top);
  };
  const porSector = agrupa((i) => (i.sector ? i.sector.split(",").map((s) => s.trim()) : ["Sin sector"])).map((b) => ({
    ...b,
    href: `/intereses?sector=${encodeURIComponent(b.clave)}`,
  }));
  const porRme = agrupa((i) => [i.rme_nombre ?? "Sin RME"]).map((b) => ({ ...b, href: `/intereses?rme=${encodeURIComponent(b.clave)}` }));

  // nuevos intereses por mes (últimos 12 meses)
  const porMes: Barra[] = (() => {
    const hoy = new Date();
    const out: Barra[] = [];
    for (let k = 11; k >= 0; k--) {
      const d = new Date(hoy.getFullYear(), hoy.getMonth() - k, 1);
      const clave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const n = base.filter((i) => (i.fecha_inicio ?? "").startsWith(clave)).length;
      out.push({ clave, etiqueta: `${MESES[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`, valor: n, texto: plural(n, "interés nuevo", "intereses nuevos") });
    }
    return out;
  })();

  const grandesFrios = enSeguimiento
    .filter((i) => (i.dias_sin_novedad ?? 0) > UMBRALES.tocarBaseDias && (i.monto_usd ?? 0) > 0)
    .sort((a, b) => (b.monto_usd ?? 0) - (a.monto_usd ?? 0))
    .slice(0, 8);
  const top = [...enSeguimiento].sort((a, b) => puntaje(b).total - puntaje(a).total).slice(0, 8);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold">Tablero</h1>
          <p className="text-ink-2 text-sm">Panorama del portafolio de intereses de inversión.</p>
        </div>
        <div className="flex flex-wrap gap-2 ml-auto items-center">
          <select className="select !w-auto" value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Sector">
            <option value="">Todos los sectores</option>
            {sectores.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select className="select !w-auto" value={rme} onChange={(e) => setRme(e.target.value)} aria-label="Representación">
            <option value="">Todas las RMEs</option>
            {rmes.map((s) => <option key={s}>{s}</option>)}
          </select>
          <div className="inline-flex rounded-lg border border-line overflow-hidden" role="group" aria-label="Medida">
            {(["conteo", "monto"] as const).map((m) => (
              <button key={m} onClick={() => setMedida(m)} className={`px-3 py-1.5 text-[13px] font-semibold ${medida === m ? "bg-accent text-accent-text" : "bg-surface text-ink-2"}`}>
                {m === "conteo" ? "Número" : "Monto"}
              </button>
            ))}
          </div>
          <label className="text-[13px] text-ink-2 inline-flex items-center gap-1.5">
            <input type="checkbox" checked={incluirInactivos} onChange={(e) => setIncluirInactivos(e.target.checked)} /> Incluir dormidos y descartados
          </label>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi titulo="En seguimiento" valor={mdd(montoSeg, "$0")} nota={`${plural(enSeguimiento.length, "interés activo", "intereses activos")} · solo ${conMonto} tienen monto`} href="/intereses" />
        <Kpi titulo="Materializado" valor={mdd(montoMat, "$0")} nota={plural(materializados.length, "inversión concretada", "inversiones concretadas")} href="/intereses?etapa=concretado" />
        <Kpi titulo="Le toca a la JDE" valor={String(nosToca)} nota={`Escribieron en los últimos ${UMBRALES.responderMax} días · ${nosTocaTodos.length - nosToca} más antiguos`} href="/semana" />
        <Kpi titulo={`Fríos (+${UMBRALES.dormidoDias} días)`} valor={String(frios.length)} nota={`${mdd(montoFrio, "$0")} en riesgo · ${dormidos} dormidos · ${descartados} descartados`} href="/intereses?salud=frio" />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className="card p-4">
          <h2 className="font-bold">Embudo por etapa</h2>
          <p className="text-[12px] text-ink-3 mb-3">{medida === "conteo" ? "Número de intereses" : "Monto estimado (USD)"} · clic en una barra para ver la lista</p>
          <Barras datos={embudo} titulo="Embudo por etapa" alto={24} />
        </section>
        <section className="card p-4">
          <h2 className="font-bold">Prioridades de seguimiento</h2>
          <p className="text-[12px] text-ink-3 mb-3">Puntaje calculado con monto, etapa, turno, fechas próximas y ritmo de novedades</p>
          <ul className="divide-y divide-line">
            {top.map((i) => (
              <li key={i.id} className="py-2 flex items-center gap-2">
                <span className="num font-bold w-8 text-right text-accent">{puntaje(i).total}</span>
                <Link href={`/intereses/${i.id}`} className="font-semibold hover:underline truncate flex-1">{i.nombre}</Link>
                <EtapaChip etapa={i.etapa} />
                <span className="num text-[12.5px] w-20 text-right">{mdd(i.monto_usd)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="card p-4">
          <h2 className="font-bold">Por sector</h2>
          <p className="text-[12px] text-ink-3 mb-3">Los 10 sectores principales · un interés multisectorial cuenta en cada sector</p>
          <Barras datos={porSector} titulo="Intereses por sector" />
        </section>
        <section className="card p-4">
          <h2 className="font-bold">Por representación</h2>
          <p className="text-[12px] text-ink-3 mb-3">Las 10 RMEs con más actividad</p>
          <Barras datos={porRme} titulo="Intereses por RME" />
        </section>
        <section className="card p-4">
          <h2 className="font-bold">Intereses nuevos por mes</h2>
          <p className="text-[12px] text-ink-3 mb-3">Fecha del notice inicial · últimos 12 meses</p>
          <Columnas datos={porMes} titulo="Intereses nuevos por mes" />
        </section>
        <section className="card p-4">
          <h2 className="font-bold">Montos grandes que se enfrían</h2>
          <p className="text-[12px] text-ink-3 mb-3">Más de {UMBRALES.tocarBaseDias} días sin novedades, ordenados por monto</p>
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
      </div>
    </div>
  );
}
