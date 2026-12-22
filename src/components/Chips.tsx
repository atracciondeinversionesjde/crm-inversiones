import clsx from "clsx";
import { turno, salud, SALUD_NOMBRE, TURNO_NOMBRE } from "@/lib/reglas";
import { ETAPA_CORTO, ETAPAS, ESTATUS_NOMBRE, PRIORIDAD_NOMBRE, type Etapa, type Estatus, type InterestSummary, type Prioridad } from "@/lib/tipos";

const ETAPA_COLOR: Record<Etapa, string> = {
  identificado: "var(--seq-2)",
  evaluacion: "var(--seq-4)",
  acompanamiento: "var(--seq-5)",
  decision: "var(--seq-6)",
  aterrizado: "var(--seq-8)",
};
export function colorEtapa(e: Etapa) {
  return ETAPA_COLOR[e];
}

export function EtapaChip({ etapa, estatus }: { etapa: Etapa; estatus?: Estatus }) {
  return (
    <span className="chip" title={ETAPAS.find((e) => e.id === etapa)?.descripcion}>
      <span className="inline-block w-2 h-2 rounded-full" style={{ background: ETAPA_COLOR[etapa] }} aria-hidden />
      {ETAPA_CORTO[etapa]}
      {estatus && estatus !== "activo" && <span className="text-ink-3">· {ESTATUS_NOMBRE[estatus]}</span>}
    </span>
  );
}

export function EstatusChip({ estatus }: { estatus: Estatus }) {
  if (estatus === "activo") return null;
  return (
    <span className={clsx("chip", estatus === "descartado" ? "!bg-bad-soft !text-bad" : "!bg-warn-soft !text-warn")}>
      {estatus === "descartado" ? "✕" : "☾"} {ESTATUS_NOMBRE[estatus]}
    </span>
  );
}

export function PrioridadChip({ p }: { p: Prioridad | null }) {
  if (!p) return <span className="text-ink-3">—</span>;
  return (
    <span
      className={clsx(
        "chip",
        p === "maxima" && "!bg-accent !text-accent-text",
        p === "alta" && "!bg-accent-soft !text-accent",
      )}
    >
      {PRIORIDAD_NOMBRE[p]}
    </span>
  );
}

export function TurnoChip({ i }: { i: InterestSummary }) {
  const t = turno(i);
  if (t === "nadie") return null;
  return (
    <span className={clsx("chip", t === "jde" && "!bg-info-soft !text-info", (t === "informada" || t === "sin_accion") && "!bg-good-soft !text-good")} title={TURNO_NOMBRE[t]}>
      {t === "jde" ? "● Nos toca" : t === "informada" ? "✓ RME en copia" : t === "sin_accion" ? "✓ Sin acción pendiente" : "○ Esperando"}
    </span>
  );
}

export function OrigenChip({ i }: { i: InterestSummary }) {
  if (i.origen_registro !== "aterrizaje") return null;
  return (
    <span className="chip !bg-good-soft !text-good" title="Se reportó directamente como inversión concretada, sin un interés de inversión previo registrado">
      Reportada como aterrizada
    </span>
  );
}

export function SaludChip({ i }: { i: InterestSummary }) {
  const s = salud(i);
  if (s === "cerrado") return null;
  const dias = i.dias_sin_novedad ?? 0;
  return (
    <span
      className={clsx("chip num", s === "frio" && "!bg-bad-soft !text-bad", s === "enfriandose" && "!bg-warn-soft !text-warn", s === "activo" && "!bg-good-soft !text-good")}
      title={SALUD_NOMBRE[s]}
    >
      {s === "frio" ? "▼" : s === "enfriandose" ? "◆" : "▲"} {dias} d
    </span>
  );
}
