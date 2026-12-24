"use client";
import clsx from "clsx";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Barras, Columnas, type Barra } from "@/components/Barras";
import { BarraEstados, type Segmento } from "@/components/BarraEstados";
import { colorEtapa } from "@/components/Chips";
import { SelectorPeriodo } from "@/components/SelectorPeriodo";
import { fechaCorta, mdd, plural } from "@/lib/formato";
import { describirPeriodo, enPeriodo, MESES_CORTO, paramDePeriodo, periodoDeParam, type Periodo } from "@/lib/periodo";
import { turno, UMBRALES } from "@/lib/reglas";
import { ETAPAS, HITO_NOMBRE, type Hito, type InterestSummary } from "@/lib/tipos";
import { conCarta, enFiltros, montoDe, PDE_INTERES, RECONOCIMIENTO_FILTRO, reconocimientoDe, situacionDe, tieneMonto, type FiltroPDEInteres, type FiltroReconocimiento } from "@/lib/universo";

export type LogroTablero = { noticeId: string; fecha: string | null; hito: Hito; remitente: string | null; interestId: string };

const C = {
  bueno: "var(--color-good)",
  info: "var(--color-info)",
  aviso: "var(--color-warn)",
  malo: "var(--color-bad)",
  neutro: "var(--color-ink-3)",
  neutro2: "var(--color-ink-2)",
};
const ETAPAS_ACTIVAS = ETAPAS.filter((e) => e.id !== "aterrizado");

function Cifra({ titulo, valor, nota, href }: { titulo: string; valor: string; nota?: React.ReactNode; href?: string }) {
  const c = (
    <div className={clsx("rounded-lg border border-line p-3 h-full", href && "hover:border-ink-3")}>
      <div className="text-[12px] font-semibold text-ink-2">{titulo}</div>
      <div className="text-[24px] font-bold num leading-tight mt-0.5">{valor}</div>
      {nota && <div className="text-[12px] text-ink-3 mt-1">{nota}</div>}
    </div>
  );
  return href ? <Link href={href} className="block">{c}</Link> : c;
}

function Pendiente({ n, texto, href, tono }: { n: number; texto: React.ReactNode; href: string; tono: "info" | "warn" | "accent" | "bad" }) {
  const t = { info: "bg-info-soft text-info", warn: "bg-warn-soft text-warn", accent: "bg-accent-soft text-accent", bad: "bg-bad-soft text-bad" }[tono];
  return (
    <Link href={href} className={clsx("rounded-lg p-3 hover:underline block", n ? t : "bg-surface-2 text-ink-3")}>
      <b className="num text-[22px] leading-none block">{n}</b>
      <span className="text-[12.5px]">{texto}</span>
    </Link>
  );
}

export function Tablero({
  intereses, logros, porRevisar = 0, hoy, inicial,
}: {
  intereses: InterestSummary[]; logros: LogroTablero[]; porRevisar?: number; hoy: string; inicial: Record<string, string>;
}) {
  const [periodo, setPeriodoState] = useState<Periodo>(() => periodoDeParam(inicial.periodo));
  const [sector, setSectorState] = useState(inicial.sector ?? "");
  const [rme, setRmeState] = useState(inicial.rme ?? "");
  const [pde, setPdeState] = useState<FiltroPDEInteres>((inicial.pde as FiltroPDEInteres) ?? "");
  const [recon, setReconState] = useState<FiltroReconocimiento>((inicial.reconocimiento as FiltroReconocimiento) ?? "");
  const [desglose, setDesglose] = useState<"rme" | "sector" | "pais">("rme");
  const [copiado, setCopiado] = useState(false);

  // Los controles quedan en la dirección (se puede compartir el enlace con el mismo corte)
  const sincronizar = (c: Partial<{ periodo: Periodo; sector: string; rme: string; pde: string; reconocimiento: string }>) => {
    const v = { periodo, sector, rme, pde, reconocimiento: recon, ...c };
    const q = new URLSearchParams();
    if (v.periodo.length) q.set("periodo", paramDePeriodo(v.periodo));
    for (const k of ["sector", "rme", "pde", "reconocimiento"] as const) if (v[k]) q.set(k, v[k]);
    window.history.replaceState(null, "", q.size ? `/?${q}` : "/");
  };
  const setPeriodo = (p: Periodo) => { setPeriodoState(p); sincronizar({ periodo: p }); };
  const setSector = (x: string) => { setSectorState(x); sincronizar({ sector: x }); };
  const setRme = (x: string) => { setRmeState(x); sincronizar({ rme: x }); };
  const setPde = (x: FiltroPDEInteres) => { setPdeState(x); sincronizar({ pde: x }); };
  const setRecon = (x: FiltroReconocimiento) => { setReconState(x); sincronizar({ reconocimiento: x }); };

  const sectores = useMemo(() => [...new Set(intereses.flatMap((i) => (i.sector ?? "").split(",").map((s) => s.trim())).filter(Boolean))].sort(), [intereses]);
  const rmes = useMemo(() => [...new Set(intereses.map((i) => i.rme_nombre).filter(Boolean) as string[])].sort(), [intereses]);
  const anios = useMemo(() => {
    const ys = intereses.flatMap((i) => [i.fecha_inicio, i.fecha_aterrizaje]).filter(Boolean).map((f) => Number(f!.slice(0, 4)));
    const ay = Number(hoy.slice(0, 4));
    const min = Math.max(Math.min(ay, ...ys), ay - 6);
    return Array.from({ length: ay - min + 1 }, (_, k) => ay - k);
  }, [intereses, hoy]);

  const suma = (xs: InterestSummary[]) => xs.reduce((s, i) => s + montoDe(i), 0);
  const sinMonto = (xs: InterestSummary[]) => xs.filter((i) => !tieneMonto(i)).length;
  const textoPeriodo = describirPeriodo(periodo, hoy);

  // Contexto: RME, sector y PDE (lo respetan los tres bloques)
  const contexto = intereses.filter(
    (i) => (!sector || (i.sector ?? "").includes(sector)) && (!rme || i.rme_nombre === rme) && enFiltros(i, { pde, reconocimiento: recon }),
  );
  const nombrePDE = PDE_INTERES.find((o) => o.id === pde)?.nombre;
  const nombreRecon = RECONOCIMIENTO_FILTRO.find((o) => o.id === recon)?.nombre.replace(/^· /, "Aterrizada ");
  const enlace = (extra: Record<string, string>, por?: "inicio" | "aterrizaje") => {
    const q = new URLSearchParams();
    if (sector) q.set("sector", sector);
    if (rme) q.set("rme", rme);
    if (pde) q.set("pde", pde);
    if (recon) q.set("reconocimiento", recon);
    if (por && periodo.length) { q.set("periodo", paramDePeriodo(periodo)); q.set("por", por); }
    for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v);
    return `/intereses?${q}`;
  };
  const seg = (clave: string, nombre: string, xs: InterestSummary[], color: string, href: string, ayuda?: string): Segmento => ({ clave, nombre, n: xs.length, monto: suma(xs), color, href, ayuda });

  // ============ 1) ¿Qué logramos? — inversión aterrizada en el periodo (fecha de aterrizaje)
  const aterrizadasTodas = contexto.filter((i) => i.etapa === "aterrizado");
  const aterrizadas = aterrizadasTodas.filter((i) => enPeriodo(i.fecha_aterrizaje, periodo));
  const aterrSinFecha = periodo.length ? aterrizadasTodas.filter((i) => !i.fecha_aterrizaje).length : 0;
  // Solo cuenta como logro de la RME en el PDE la aterrizada con carta de reconocimiento (de la empresa o de la SEDECO).
  // Un interés que aterrizó sin carta (p. ej. Hyundai Mobis) se sigue mostrando, pero aparte.
  const conCartaA = aterrizadas.filter(conCarta);
  const interesSinCarta = aterrizadas.filter((i) => !conCarta(i) && i.origen_registro === "interes");
  const sinReporte = aterrizadas.filter((i) => !conCarta(i) && i.origen_registro !== "interes");
  const etiquetaAterrizada = (i: InterestSummary) => (conCarta(i) ? "Con carta" : i.origen_registro === "interes" ? "Fue interés, sin carta" : "No reportada, sin carta");
  const empleos = aterrizadas.reduce((s, i) => s + (i.empleos ?? 0), 0);
  const rec = (r: string) => aterrizadas.filter((i) => reconocimientoDe(i) === r);
  const pdeAterrizadas: Segmento[] = [
    seg("registrado_pde", "Registrada en el PDE (con carta)", rec("registrado_pde"), C.bueno, enlace({ situacion: "aterrizada", reconocimiento: "registrado_pde" }, "aterrizaje")),
    seg("preaprobado", "Pre-aprobada", rec("preaprobado"), C.info, enlace({ situacion: "aterrizada", reconocimiento: "preaprobado" }, "aterrizaje"), "Aprobada por el equipo; falta que salga publicada en el PDE"),
    seg("sin_carta", "Sin carta", rec("sin_carta"), C.neutro, enlace({ situacion: "aterrizada", reconocimiento: "sin_carta" }, "aterrizaje")),
    seg("rechazado", "Rechazada", rec("rechazado"), C.malo, enlace({ situacion: "aterrizada", reconocimiento: "rechazado" }, "aterrizaje")),
  ];
  const mayores = [...aterrizadas].sort((a, b) => montoDe(b) - montoDe(a)).slice(0, 5);
  const idsContexto = new Set(contexto.map((i) => i.id));
  const nombrePorId = new Map(intereses.map((i) => [i.id, i.nombre]));
  const hitos = logros.filter((l) => idsContexto.has(l.interestId) && enPeriodo(l.fecha, periodo));
  const hitosPorTipo = [...hitos.reduce((m, l) => m.set(l.hito, (m.get(l.hito) ?? 0) + 1), new Map<Hito, number>())].sort((a, b) => b[1] - a[1]);

  // ============ 2) ¿Cómo va el portafolio? — intereses reportados por las RMEs, recibidos en el periodo
  const recibidos = contexto.filter((i) => i.origen_registro === "interes" && enPeriodo(i.fecha_inicio, periodo));
  const porSit = (s: string) => recibidos.filter((i) => situacionDe(i) === s);
  const situacion: Segmento[] = [
    seg("seguimiento", "En seguimiento", porSit("seguimiento"), C.info, enlace({ origen: "interes", situacion: "seguimiento" }, "inicio")),
    seg("aterrizada_carta", "Aterrizaron con carta", porSit("aterrizada").filter(conCarta), C.bueno, enlace({ origen: "interes", situacion: "aterrizada", reconocimiento: "con_carta" }, "inicio")),
    seg("aterrizada_sin", "Aterrizaron sin carta", porSit("aterrizada").filter((i) => !conCarta(i)), C.aviso, enlace({ origen: "interes", situacion: "aterrizada", reconocimiento: "sin_reconocimiento" }, "inicio"), "Aterrizaron, pero sin carta de reconocimiento no cuentan como inversión aterrizada en el PDE"),
    seg("dormido", "Dormidos", porSit("dormido"), C.neutro, enlace({ origen: "interes", situacion: "dormido" }, "inicio")),
    seg("descartado", "Descartados", porSit("descartado"), C.neutro2, enlace({ origen: "interes", situacion: "descartado" }, "inicio")),
  ];
  const activos = porSit("seguimiento");
  const montoActivos = suma(activos);
  const avanzados = activos.filter((i) => i.etapa === "acompanamiento" || i.etapa === "decision");
  const top4 = activos.filter(tieneMonto).sort((a, b) => montoDe(b) - montoDe(a)).slice(0, 4);
  const concentracion = montoActivos ? Math.round((suma(top4) / montoActivos) * 100) : 0;
  const etapas: Barra[] = ETAPAS_ACTIVAS.map((e) => {
    const xs = activos.filter((i) => i.etapa === e.id);
    return {
      clave: e.id,
      etiqueta: e.nombre,
      valor: xs.length,
      texto: `${xs.length} · ${mdd(suma(xs), "sin monto")}${sinMonto(xs) && suma(xs) ? ` (${sinMonto(xs)} sin monto)` : ""}`,
      color: colorEtapa(e.id),
      detalle: e.descripcion,
      href: enlace({ origen: "interes", situacion: "seguimiento", etapa: e.id }, "inicio"),
    };
  });
  const pdeI = (e: string) => recibidos.filter((i) => i.estatus !== "descartado" && i.pipe_registro === e);
  const pdeIntereses: Segmento[] = [
    seg("aprobado", "Registrados en el PDE", pdeI("aprobado"), C.bueno, enlace({ origen: "interes", pde: "aprobado" }, "inicio")),
    seg("preaprobado", "Pre-aprobados", pdeI("preaprobado"), C.info, enlace({ origen: "interes", pde: "preaprobado" }, "inicio"), "Aprobados por el equipo; falta que salgan publicados en el PDE"),
    seg("no_registrado", "No registrados", pdeI("no_registrado"), C.neutro, enlace({ origen: "interes", pde: "no_registrado" }, "inicio")),
    seg("rechazado", "Rechazados", pdeI("rechazado"), C.malo, enlace({ origen: "interes", pde: "rechazado" }, "inicio")),
  ];
  // Intereses nuevos por mes: los meses elegidos (o los últimos 12)
  const mesesGrafica = periodo.length
    ? [...periodo].sort().slice(-24)
    : Array.from({ length: 12 }, (_, k) => {
        const d = new Date(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)) - 12 + k, 1);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      });
  const nuevosPorMes: Barra[] = mesesGrafica.map((m) => {
    const n = contexto.filter((i) => i.origen_registro === "interes" && (i.fecha_inicio ?? "").startsWith(m)).length;
    return { clave: m, etiqueta: `${MESES_CORTO[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`, valor: n, texto: plural(n, "interés nuevo", "intereses nuevos") };
  });

  // ¿De dónde vienen? (intereses recibidos y monto aterrizado en el periodo)
  const claveDe = (i: InterestSummary): string[] =>
    desglose === "rme" ? [i.rme_nombre ?? "Sin RME"] : desglose === "pais" ? [i.pais ?? "Sin país"] : i.sector ? i.sector.split(",").map((s) => s.trim()) : ["Sin sector"];
  const origenes: Barra[] = (() => {
    const m = new Map<string, { n: number; aterr: number; monto: number }>();
    const v = (k: string) => m.get(k) ?? m.set(k, { n: 0, aterr: 0, monto: 0 }).get(k)!;
    for (const i of recibidos) for (const k of claveDe(i)) v(k).n++;
    for (const i of aterrizadas) for (const k of claveDe(i)) { v(k).aterr++; v(k).monto += montoDe(i); }
    return [...m.entries()]
      .filter(([, x]) => x.n > 0)
      .map(([k, x]) => ({
        clave: k,
        etiqueta: k,
        valor: x.n,
        texto: `${x.n}${x.aterr ? ` · ${plural(x.aterr, "aterrizada", "aterrizadas")}${x.monto ? ` ${mdd(x.monto)}` : ""}` : ""}`,
        detalle: `${plural(x.n, "interés recibido", "intereses recibidos")} · ${plural(x.aterr, "inversión aterrizada", "inversiones aterrizadas")} (${mdd(x.monto, "$0")})`,
        href: desglose === "rme" ? enlace({ rme: k }) : desglose === "sector" ? enlace({ sector: k }) : undefined,
      }))
      .sort((a, b) => b.valor - a.valor)
      .slice(0, 10);
  })();

  // ============ 3) ¿Qué nos toca? — hoy (no depende del periodo)
  const seguimientoHoy = contexto.filter((i) => situacionDe(i) === "seguimiento");
  const nosToca = seguimientoHoy.filter((i) => turno(i) === "jde" && (i.dias_sin_novedad ?? 0) <= UMBRALES.responderMax).length;
  const frios = seguimientoHoy.filter((i) => (i.dias_sin_novedad ?? 0) > UMBRALES.dormidoDias);
  const enEsperaPDE = contexto.filter((i) => i.pipe_registro === "preaprobado" || (i.etapa === "aterrizado" && reconocimientoDe(i) === "preaprobado")).length;

  // ============ Resumen para informe
  function copiarResumen() {
    const ctx = [rme && `RME: ${rme}`, sector && `sector: ${sector}`, nombrePDE, nombreRecon].filter(Boolean).join(", ");
    // Etiquetas del resumen en singular y plural (el PDE va siempre en mayúsculas)
    const ETIQUETA: Record<string, [string, string]> = {
      registrado_pde: ["registrada en el PDE (con carta)", "registradas en el PDE (con carta)"],
      aprobado: ["registrado en el PDE", "registrados en el PDE"],
      preaprobado: ["pre-aprobada", "pre-aprobadas"],
      sin_carta: ["sin carta", "sin carta"],
      no_registrado: ["no registrado", "no registrados"],
      rechazado: ["rechazada", "rechazadas"],
    };
    const lista = (ss: Segmento[], masculino = false) =>
      ss
        .filter((x) => x.n)
        .map((x) => {
          const [uno, varios] = ETIQUETA[x.clave] ?? [x.nombre.toLowerCase(), x.nombre.toLowerCase()];
          const t = x.n === 1 ? uno : varios;
          return `${x.n} ${masculino ? t.replace(/pre-aprobada(s?)/, "pre-aprobado$1").replace(/rechazada(s?)/, "rechazado$1") : t}`;
        })
        .join(", ") || "sin registros";
    const lineas = [
      `Periodo: ${textoPeriodo}${ctx ? ` (${ctx})` : ""}.`,
      `• Inversión aterrizada: ${plural(aterrizadas.length, "proyecto", "proyectos")} por ${mdd(suma(aterrizadas), "$0")} USD${empleos ? ` y ${empleos.toLocaleString("es-MX")} empleos` : ""}: ${conCartaA.length} con carta de reconocimiento (${mdd(suma(conCartaA), "$0")}); sin carta: ${interesSinCarta.length} que fueron interés reportado por una RME (${mdd(suma(interesSinCarta), "$0")}) y ${sinReporte.length} no reportadas como interés (${mdd(suma(sinReporte), "$0")}).${aterrSinFecha ? ` Además hay ${aterrSinFecha} sin fecha de aterrizaje registrada.` : ""}`,
      `• Reconocimiento en el PDE de lo aterrizado: ${lista(pdeAterrizadas)}.`,
      `• Intereses recibidos de las RMEs: ${recibidos.length}; hoy ${activos.length} siguen en seguimiento (${mdd(montoActivos, "$0")} estimados; ${sinMonto(activos)} sin monto), ${porSit("aterrizada").length} ya aterrizaron (${porSit("aterrizada").filter(conCarta).length} con carta), ${porSit("dormido").length} dormidos y ${porSit("descartado").length} descartados.`,
      concentracion >= 50 && top4.length >= 4 ? `• ${top4.length} proyectos concentran el ${concentracion}% del monto estimado (${top4.map((i) => i.nombre).join(", ")}); ${mdd(suma(avanzados), "$0")} están en acompañamiento o por decidir.` : "",
      `• Registro de los intereses en el PDE: ${lista(pdeIntereses, true)}.`,
      hitos.length ? `• Logros del acompañamiento: ${plural(hitos.length, "logro", "logros")} (${hitosPorTipo.map(([h, n]) => `${HITO_NOMBRE[h]}: ${n}`).join("; ")}).` : "",
    ].filter(Boolean);
    navigator.clipboard.writeText(lineas.join("\n")).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    });
  }

  return (
    <div className="space-y-5">
      {/* Encabezado y controles (solo 3) */}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold">Tablero</h1>
          <p className="text-ink-2 text-sm">
            {textoPeriodo}{rme ? ` · ${rme}` : ""}{sector ? ` · ${sector}` : ""}{nombrePDE ? ` · ${nombrePDE}` : ""}{nombreRecon ? ` · ${nombreRecon}` : ""} · clic en cualquier cifra para ver la lista
          </p>
        </div>
        <div className="flex flex-wrap gap-2 ml-auto items-center">
          <SelectorPeriodo valor={periodo} on={setPeriodo} anios={anios} hoy={hoy} />
          <select className="select !w-auto max-w-48" value={rme} onChange={(e) => setRme(e.target.value)} aria-label="Representación">
            <option value="">Todas las RMEs</option>
            {rmes.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select className="select !w-auto max-w-48" value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Sector">
            <option value="">Todos los sectores</option>
            {sectores.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select className={clsx("select !w-auto max-w-56", pde && "!border-accent")} value={pde} onChange={(e) => setPde(e.target.value as FiltroPDEInteres)} aria-label="PDE del interés">
            <option value="">PDE del interés: todos</option>
            {PDE_INTERES.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
          </select>
          <select className={clsx("select !w-auto max-w-56", recon && "!border-accent")} value={recon} onChange={(e) => setRecon(e.target.value as FiltroReconocimiento)} aria-label="Carta de la aterrizada">
            <option value="">Carta de la aterrizada: todas</option>
            {RECONOCIMIENTO_FILTRO.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
          </select>
          <button className="btn" onClick={copiarResumen} title="Copia un párrafo con las cifras del periodo, listo para un informe">
            {copiado ? "✓ Copiado" : "Copiar resumen"}
          </button>
        </div>
      </div>

      {/* 1) ¿Qué logramos? */}
      <section className="card p-4 space-y-4">
        <div>
          <h2 className="font-bold text-lg">¿Qué logramos?</h2>
          <p className="text-[12px] text-ink-3">
            Inversión aterrizada en el periodo (por fecha de aterrizaje)
            {aterrSinFecha ? <> · <Link href="/revisar" className="text-warn underline">{plural(aterrSinFecha, "aterrizada sin fecha", "aterrizadas sin fecha")}</Link> no entran al periodo</> : null}
          </p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Cifra
            titulo="Inversión aterrizada"
            valor={mdd(suma(aterrizadas), "$0")}
            nota={<>{plural(aterrizadas.length, "proyecto", "proyectos")}{empleos ? ` · ${empleos.toLocaleString("es-MX")} empleos` : ""}{sinMonto(aterrizadas) ? ` · ${sinMonto(aterrizadas)} sin monto` : ""}</>}
            href={enlace({ situacion: "aterrizada" }, "aterrizaje")}
          />
          <Cifra
            titulo="Con carta de reconocimiento"
            valor={mdd(suma(conCartaA), "$0")}
            nota={<>{plural(conCartaA.length, "proyecto", "proyectos")} · cuentan como logro de la RME en el PDE</>}
            href={enlace({ situacion: "aterrizada", reconocimiento: "con_carta" }, "aterrizaje")}
          />
          <Cifra
            titulo="Fue interés, aterrizó sin carta"
            valor={mdd(suma(interesSinCarta), "$0")}
            nota={<>{plural(interesSinCarta.length, "proyecto", "proyectos")} que reportó una RME{interesSinCarta.filter((i) => i.pipe_registro === "aprobado").length ? ` (${interesSinCarta.filter((i) => i.pipe_registro === "aprobado").length} registrados como interés en el PDE)` : ""}; sin carta no cuentan como aterrizada</>}
            href={enlace({ situacion: "aterrizada", origen: "interes", reconocimiento: "sin_reconocimiento" }, "aterrizaje")}
          />
          <Cifra
            titulo="No reportada y sin carta"
            valor={mdd(suma(sinReporte), "$0")}
            nota={<>{plural(sinReporte.length, "proyecto", "proyectos")} que se conocieron ya concretados</>}
            href={enlace({ situacion: "aterrizada", origen: "aterrizaje", reconocimiento: "sin_reconocimiento" }, "aterrizaje")}
          />
        </div>
        <div className="grid lg:grid-cols-2 gap-5">
          <div className="space-y-4">
            <div>
              <h3 className="font-semibold text-[13.5px]">Reconocimiento en el PDE de lo aterrizado</h3>
              <p className="text-[12px] text-ink-3 mb-2">
                Ancho según el monto · requiere carta de la empresa o de la SEDECO · <Link href="/pde" className="text-accent hover:underline">corte del PDE</Link>
              </p>
              <BarraEstados segmentos={pdeAterrizadas} por="monto" unidad={["inversión", "inversiones"]} titulo="Reconocimiento en el PDE de lo aterrizado" />
            </div>
            <div>
              <h3 className="font-semibold text-[13.5px] mb-1">Las más grandes</h3>
              <ul className="divide-y divide-line text-[13px]">
                {mayores.map((i) => (
                  <li key={i.id} className="py-1.5 flex items-center gap-2">
                    <Link href={`/intereses/${i.id}`} className="font-semibold hover:underline truncate flex-1">{i.nombre}</Link>
                    <span className="text-[12px] text-ink-3 truncate max-w-[40%]">{etiquetaAterrizada(i)} · {fechaCorta(i.fecha_aterrizaje)}</span>
                    <span className="num w-20 text-right font-semibold">{mdd(montoDe(i))}</span>
                  </li>
                ))}
                {!mayores.length && <li className="py-1.5 text-ink-3">Sin inversiones aterrizadas en el periodo.</li>}
              </ul>
            </div>
          </div>
          <div>
            <h3 className="font-semibold text-[13.5px]">Logros del acompañamiento <span className="text-ink-3 font-normal">({hitos.length})</span></h3>
            <p className="text-[12px] text-ink-3 mb-2">Contactos, reuniones, visitas, propuestas y decisiones derivadas de las gestiones de la JDE</p>
            {hitosPorTipo.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {hitosPorTipo.map(([h, n]) => <span key={h} className="chip">★ {HITO_NOMBRE[h]} <b className="num ml-1">{n}</b></span>)}
              </div>
            )}
            <ul className="divide-y divide-line text-[12.5px]">
              {hitos.slice(0, 7).map((l) => (
                <li key={`${l.noticeId}-${l.interestId}`} className="py-1.5 flex gap-2">
                  <span className="text-ink-3 w-20 shrink-0">{fechaCorta(l.fecha)}</span>
                  <span className="min-w-0">
                    <Link href={`/intereses/${l.interestId}`} className="font-semibold hover:underline">{nombrePorId.get(l.interestId) ?? "—"}</Link>
                    <span className="text-good"> · {HITO_NOMBRE[l.hito]}</span>
                    {l.remitente && <span className="text-ink-3"> · {l.remitente}</span>}
                  </span>
                </li>
              ))}
              {!hitos.length && <li className="py-1.5 text-ink-3">Sin logros registrados en el periodo.</li>}
            </ul>
          </div>
        </div>
      </section>

      {/* 2) ¿Cómo va el portafolio? */}
      <section className="card p-4 space-y-4">
        <div>
          <h2 className="font-bold text-lg">¿Cómo va el portafolio?</h2>
          <p className="text-[12px] text-ink-3">Intereses reportados por las RMEs y recibidos en el periodo (por fecha del notice inicial), con su situación de hoy</p>
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          <Cifra
            titulo="Intereses recibidos"
            valor={String(recibidos.length)}
            nota={<>{porSit("aterrizada").length} ya aterrizaron ({recibidos.length ? Math.round((porSit("aterrizada").length / recibidos.length) * 100) : 0}%) · {porSit("aterrizada").filter(conCarta).length} con carta</>}
            href={enlace({ origen: "interes" }, "inicio")}
          />
          <Cifra
            titulo="Monto estimado en seguimiento"
            valor={mdd(montoActivos, "$0")}
            nota={<>{plural(activos.length, "interés activo", "intereses activos")} · <b className="text-warn">{sinMonto(activos)} sin monto</b> (no suman)</>}
            href={enlace({ origen: "interes", situacion: "seguimiento" }, "inicio")}
          />
          <Cifra
            titulo="En etapas avanzadas"
            valor={mdd(suma(avanzados), "$0")}
            nota={<>{plural(avanzados.length, "interés", "intereses")} en acompañamiento o por decidir</>}
            href={enlace({ origen: "interes", situacion: "seguimiento", etapa: "acompanamiento,decision" }, "inicio")}
          />
        </div>
        {concentracion >= 50 && top4.length >= 4 && (
          <p className="text-[12.5px] rounded-lg bg-warn-soft text-warn px-3 py-2">
            <b>{top4.length} proyectos concentran el {concentracion}% del monto estimado:</b>{" "}
            {top4.map((i, k) => (
              <span key={i.id}>
                <Link href={`/intereses/${i.id}`} className="underline">{i.nombre}</Link> ({mdd(montoDe(i))}){k < top4.length - 1 ? ", " : ""}
              </span>
            ))}
            . El total depende mucho de estas estimaciones.
          </p>
        )}
        <div className="grid lg:grid-cols-2 gap-5">
          <div className="space-y-4">
            <div>
              <h3 className="font-semibold text-[13.5px] mb-2">Situación hoy de los recibidos</h3>
              <BarraEstados segmentos={situacion} unidad={["interés", "intereses"]} titulo="Situación hoy de los intereses recibidos" />
            </div>
            <div>
              <h3 className="font-semibold text-[13.5px] mb-2">Etapa de los que siguen activos</h3>
              <Barras datos={etapas} titulo="Etapa de los intereses activos" alto={22} />
            </div>
            <div>
              <h3 className="font-semibold text-[13.5px]">Registro de los intereses en el PDE</h3>
              <p className="text-[12px] text-ink-3 mb-2">Sin contar los descartados</p>
              <BarraEstados segmentos={pdeIntereses} unidad={["interés", "intereses"]} titulo="Registro de los intereses en el PDE" />
            </div>
          </div>
          <div className="space-y-4">
            <div>
              <h3 className="font-semibold text-[13.5px]">Intereses nuevos por mes</h3>
              <p className="text-[12px] text-ink-3 mb-2">{periodo.length ? "Meses del periodo" : "Últimos 12 meses"}</p>
              <Columnas datos={nuevosPorMes} titulo="Intereses nuevos por mes" />
            </div>
            <div>
              <div className="flex items-baseline gap-2 mb-1">
                <h3 className="font-semibold text-[13.5px]">¿De dónde vienen?</h3>
                <div className="inline-flex rounded-lg border border-line overflow-hidden ml-auto" role="group" aria-label="Desglose">
                  {(["rme", "sector", "pais"] as const).map((d) => (
                    <button key={d} onClick={() => setDesglose(d)} className={clsx("px-2.5 py-1 text-[12px] font-semibold", desglose === d ? "bg-accent text-accent-text" : "bg-surface text-ink-2")}>
                      {d === "rme" ? "RME" : d === "sector" ? "Sector" : "País"}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[12px] text-ink-3 mb-2">Intereses recibidos (barra) y, al lado, lo que aterrizó en el periodo · los 10 principales</p>
              <Barras datos={origenes} titulo="¿De dónde vienen?" vacio="Sin datos en el periodo." />
            </div>
          </div>
        </div>
      </section>

      {/* 3) ¿Qué nos toca? */}
      <section className="card p-4">
        <h2 className="font-bold text-lg">¿Qué nos toca?</h2>
        <p className="text-[12px] text-ink-3 mb-3">
          Hoy, sin importar el periodo · el detalle está en <Link href="/semana" className="text-accent hover:underline">Mi semana</Link>
        </p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Pendiente n={nosToca} tono="info" href="/semana" texto="esperan respuesta de la JDE" />
          <Pendiente n={frios.length} tono="warn" href={enlace({ situacion: "seguimiento", salud: "frio" })} texto={<>sin novedades en más de {UMBRALES.dormidoDias} días{suma(frios) ? ` · ${mdd(suma(frios))}` : ""}</>} />
          <Pendiente n={enEsperaPDE} tono="accent" href="/pde" texto="pre-aprobados en espera de publicarse en el PDE" />
          <Pendiente n={porRevisar} tono="bad" href="/revisar" texto="posibles errores de registro por revisar" />
        </div>
      </section>
    </div>
  );
}
