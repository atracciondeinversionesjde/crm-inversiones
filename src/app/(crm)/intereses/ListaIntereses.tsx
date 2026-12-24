"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { describirPeriodo, enPeriodo, periodoDeParam, type Periodo } from "@/lib/periodo";
import { EstatusChip, EtapaChip, OrigenChip, SaludChip, TurnoChip } from "@/components/Chips";
import { fechaCorta, hoyISO, mdd } from "@/lib/formato";
import { puntaje, salud, turno, type Pesos } from "@/lib/reglas";
import { FiltrosPortafolio } from "@/components/FiltrosPortafolio";
import { enFiltros, enMonto, filtrosDeParams, montoDe, reconocimientoDe, SIN_FILTROS, type FiltroMonto, type Filtros } from "@/lib/universo";
import { ETAPA_ORDEN, ETAPAS, RECONOCIMIENTO_NOMBRE, type InterestSummary } from "@/lib/tipos";

type Orden = "puntaje" | "monto" | "dias" | "nombre" | "etapa" | "fecha";

export function ListaIntereses({ intereses, inicial, pesos }: { intereses: InterestSummary[]; inicial: Record<string, string>; pesos: Pesos }) {
  const [f, setF] = useState<Filtros>(() => filtrosDeParams(inicial));
  const [conMonto, setConMonto] = useState<FiltroMonto>((inicial.monto as FiltroMonto) || "");
  const [texto, setTexto] = useState(inicial.q ?? "");
  const [etapa, setEtapa] = useState(inicial.etapa ?? "");
  const [estatus, setEstatus] = useState(inicial.estatus ?? "");
  const [sector, setSector] = useState(inicial.sector ?? "");
  const [rme, setRme] = useState(inicial.rme ?? "");
  const [turnoF, setTurnoF] = useState(inicial.turno ?? "");
  const [saludF, setSaludF] = useState(inicial.salud ?? "");
  const [orden, setOrden] = useState<Orden>((inicial.orden as Orden) ?? "puntaje");
  // Periodo que viene del tablero: meses de la fecha del notice inicial («inicio») o del aterrizaje («aterrizaje»)
  const [periodo, setPeriodo] = useState<Periodo>(() => periodoDeParam(inicial.periodo));
  const porFecha = inicial.por === "aterrizaje" ? "aterrizaje" : "inicio";

  const sectores = useMemo(
    () => [...new Set(intereses.flatMap((i) => (i.sector ?? "").split(",").map((s) => s.trim())).filter(Boolean))].sort(),
    [intereses],
  );
  const rmes = useMemo(() => [...new Set(intereses.map((i) => i.rme_nombre).filter(Boolean) as string[])].sort(), [intereses]);

  const filas = useMemo(() => {
    const t = texto.trim().toLowerCase();
    const xs = intereses
      .filter((i) => {
        if (!enFiltros(i, f) || !enMonto(i, conMonto)) return false;
        if (etapa && !etapa.split(",").includes(i.etapa)) return false;
        if (periodo.length && !enPeriodo(porFecha === "aterrizaje" ? i.fecha_aterrizaje : i.fecha_inicio, periodo)) return false;
        if (estatus && i.estatus !== estatus) return false;
        if (sector && !(i.sector ?? "").includes(sector)) return false;
        if (rme && i.rme_nombre !== rme) return false;
        if (turnoF && (turnoF === "contraparte" ? turno(i) === "jde" || turno(i) === "nadie" : turno(i) !== turnoF)) return false;
        if (saludF && salud(i) !== saludF) return false;
        if (t) {
          const hay = [i.nombre, i.ref_inicial, i.rme_nombre, i.pais, i.sector, i.descripcion_corta, i.ultimo_notice_numero]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(t)) return false;
        }
        return true;
      })
      .map((i) => ({ i, p: puntaje(i, pesos).total }));
    const cmp: Record<Orden, (a: (typeof xs)[0], b: (typeof xs)[0]) => number> = {
      puntaje: (a, b) => b.p - a.p,
      monto: (a, b) => montoDe(b.i) - montoDe(a.i),
      dias: (a, b) => (b.i.dias_sin_novedad ?? 0) - (a.i.dias_sin_novedad ?? 0),
      nombre: (a, b) => a.i.nombre.localeCompare(b.i.nombre, "es"),
      etapa: (a, b) => ETAPA_ORDEN[b.i.etapa] - ETAPA_ORDEN[a.i.etapa],
      fecha: (a, b) => (b.i.fecha_inicio ?? "").localeCompare(a.i.fecha_inicio ?? ""),
    };
    return xs.sort(cmp[orden]);
  }, [intereses, texto, etapa, estatus, sector, rme, turnoF, saludF, orden, f, conMonto, pesos, periodo, porFecha]);

  const total = filas.reduce((s, f) => s + montoDe(f.i), 0);

  function exportar() {
    const cab = ["Referencia", "Inversionista", "Origen", "Fecha", "RME", "País", "Sector", "Etapa", "Estatus", "Puntaje", "Monto estimado USD", "Monto aterrizado USD", "PDE (interés)", "Reconocimiento (aterrizada)", "Días sin novedad", "Último notice", "Resumen ejecutivo"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lineas = filas.map(({ i, p }) =>
      [i.ref_inicial, i.nombre, i.origen_registro === "aterrizaje" ? "No reportada como interés" : "Reportada como interés", i.fecha_inicio, i.rme_nombre, i.pais, i.sector, ETAPAS.find((e) => e.id === i.etapa)?.nombre, i.estatus, p, i.monto_usd, i.monto_aterrizado_usd, i.pipe_registro, i.etapa === "aterrizado" ? RECONOCIMIENTO_NOMBRE[reconocimientoDe(i)] : "", i.dias_sin_novedad, i.ultimo_notice_numero, i.resumen_ejecutivo ?? i.descripcion_corta]
        .map(esc)
        .join(","),
    );
    const blob = new Blob(["﻿" + [cab.map(esc).join(","), ...lineas].join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `intereses_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  const limpiar = () => {
    setTexto(""); setEtapa(""); setEstatus(""); setF(SIN_FILTROS); setConMonto(""); setSector(""); setRme(""); setTurnoF(""); setSaludF(""); setPeriodo([]);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold">Intereses de inversión</h1>
          <p className="text-ink-2 text-sm">
            {filas.length} de {intereses.length} · {mdd(total, "$0")} en la selección
          </p>
        </div>
        <div className="ml-auto flex gap-2">
          <button className="btn" onClick={exportar}>Exportar CSV</button>
          <Link href="/captura" className="btn btn-primary">+ Capturar interés o notice</Link>
        </div>
      </div>

      <div className="card p-3 flex flex-wrap gap-2 items-center">
        {periodo.length > 0 && (
          <span className="chip !bg-accent-soft !text-accent w-full sm:w-auto">
            {porFecha === "aterrizaje" ? "Aterrizadas en" : "Recibidos en"}: {describirPeriodo(periodo, hoyISO())}
            <button className="ml-2 font-bold" onClick={() => setPeriodo([])} aria-label="Quitar el periodo">×</button>
          </span>
        )}
        <FiltrosPortafolio f={f} on={setF} className="w-full" />
        <input className="input !w-64" placeholder="Buscar empresa, referencia, RME…" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <select className="select !w-auto" value={etapa} onChange={(e) => setEtapa(e.target.value)} aria-label="Etapa">
          <option value="">Todas las etapas</option>
          {ETAPAS.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          {etapa.includes(",") && <option value={etapa}>{etapa.split(",").map((x) => ETAPAS.find((e) => e.id === x)?.nombre ?? x).join(" y ")}</option>}
        </select>
        <select className="select !w-auto" value={estatus} onChange={(e) => setEstatus(e.target.value)} aria-label="Estatus">
          <option value="">Todos los estatus</option>
          <option value="activo">Activos</option>
          <option value="dormido">Dormidos</option>
          <option value="descartado">Descartados</option>
        </select>
        <select className="select !w-auto" value={conMonto} onChange={(e) => setConMonto(e.target.value as FiltroMonto)} aria-label="Monto">
          <option value="">Con y sin monto</option>
          <option value="con">Con monto identificado</option>
          <option value="sin">Sin monto identificado</option>
        </select>
        <select className="select !w-auto" value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Sector">
          <option value="">Todos los sectores</option>
          {sectores.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="select !w-auto max-w-48" value={rme} onChange={(e) => setRme(e.target.value)} aria-label="RME">
          <option value="">Todas las RMEs</option>
          {rmes.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="select !w-auto" value={turnoF} onChange={(e) => setTurnoF(e.target.value)} aria-label="Turno">
          <option value="">Cualquier turno</option>
          <option value="jde">Le toca a la JDE</option>
          <option value="contraparte">Nada pendiente de la JDE</option>
        </select>
        <select className="select !w-auto" value={saludF} onChange={(e) => setSaludF(e.target.value)} aria-label="Ritmo">
          <option value="">Cualquier ritmo</option>
          <option value="activo">Con movimiento (≤45 d)</option>
          <option value="enfriandose">Enfriándose (46–120 d)</option>
          <option value="frio">Fríos (+120 d)</option>
        </select>
        <select className="select !w-auto" value={orden} onChange={(e) => setOrden(e.target.value as Orden)} aria-label="Ordenar">
          <option value="puntaje">Ordenar: prioridad calculada</option>
          <option value="monto">Ordenar: monto</option>
          <option value="dias">Ordenar: días sin novedad</option>
          <option value="etapa">Ordenar: etapa más avanzada</option>
          <option value="fecha">Ordenar: más recientes</option>
          <option value="nombre">Ordenar: nombre</option>
        </select>
        <button className="btn btn-sm" onClick={limpiar}>Limpiar</button>
      </div>

      <div className="card overflow-x-auto">
        <table className="tabla min-w-[1000px]">
          <thead>
            <tr>
              <th className="w-12" title="Prioridad calculada (ver «Cómo se prioriza»)">Pts.</th>
              <th>Inversionista</th>
              <th>RME</th>
              <th>Etapa</th>
              <th className="text-right">Monto</th>
              <th>Ritmo</th>
              <th>Última comunicación</th>
            </tr>
          </thead>
          <tbody>
            {filas.map(({ i, p }) => (
              <tr key={i.id}>
                <td className="num font-bold text-accent">{i.estatus === "activo" && i.etapa !== "aterrizado" ? p : "—"}</td>
                <td className="max-w-[320px]">
                  <Link href={`/intereses/${i.id}`} className="font-semibold hover:underline">{i.nombre}</Link>
                  <div className="text-[12px] text-ink-3">{i.ref_inicial} · {i.sector ?? "Sin sector"} · {fechaCorta(i.fecha_inicio)}</div>
                </td>
                <td className="text-[12.5px]">{i.rme_nombre ?? "—"}</td>
                <td>
                  <div className="flex flex-col gap-1 items-start">
                    <EtapaChip etapa={i.etapa} />
                    <EstatusChip estatus={i.estatus} />
                    <OrigenChip i={i} />
                  </div>
                </td>
                <td className="num text-right font-semibold" title={i.etapa === "aterrizado" && i.monto_aterrizado_usd ? "Monto aterrizado" : "Monto estimado"}>
                  {montoDe(i) ? mdd(montoDe(i)) : <span className="chip !bg-warn-soft !text-warn font-normal">Sin monto</span>}
                </td>
                <td>
                  <div className="flex flex-col gap-1 items-start">
                    <SaludChip i={i} />
                    <TurnoChip i={i} />
                  </div>
                </td>
                <td className="text-[12.5px] max-w-[360px]">
                  <span className="font-semibold">{i.ultimo_notice_numero ?? "—"}</span>
                  <span className="text-ink-3"> · {fechaCorta(i.ultimo_notice_fecha)}</span>
                  <div className="text-ink-2 line-clamp-2">{i.ultimo_notice_resumen}</div>
                </td>
              </tr>
            ))}
            {!filas.length && (
              <tr>
                <td colSpan={7} className="text-center text-ink-3 py-8">Ningún interés coincide con los filtros.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
