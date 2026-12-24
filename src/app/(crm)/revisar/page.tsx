import { Revisiones } from "@/components/Revisiones";
import { plural } from "@/lib/formato";
import { detectarRevisiones, TIPO_REVISION, type TipoRevision } from "@/lib/revision";
import { sesion } from "@/lib/sesion";
import { Auditoria } from "./Auditoria";

export default async function Revisar() {
  const { supabase, puedeEditar } = await sesion();
  const [revisiones, { data: ints }] = await Promise.all([detectarRevisiones(supabase), supabase.from("interests").select("id, nombre").order("nombre")]);
  const orden: TipoRevision[] = ["otra_empresa", "ia", "notice_duplicado", "remitente_jde", "fecha_futura", "posible_duplicado", "pde_en_espera", "aterrizada_sin_monto", "aterrizada_sin_fecha"];
  const grupos = orden.map((t) => ({ t, xs: revisiones.filter((r) => r.tipo === t) })).filter((g) => g.xs.length);
  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold">Revisar posibles errores</h1>
          <p className="text-ink-2 text-sm">
            El CRM revisa solo lo registrado: comunicaciones ligadas a la empresa equivocada, duplicados, direcciones o fechas que no cuadran y aterrizadas incompletas.
            {" "}{revisiones.length ? plural(revisiones.length, "posible error", "posibles errores") : "Nada pendiente."}
          </p>
        </div>
        {puedeEditar && <Auditoria />}
      </div>
      {grupos.map((g) => (
        <section key={g.t} className="space-y-2">
          <h2 className="font-bold">
            {TIPO_REVISION[g.t]} <span className="text-ink-3 font-normal">({g.xs.length})</span>
          </h2>
          <Revisiones revisiones={g.xs} intereses={(ints ?? []) as { id: string; nombre: string }[]} puedeEditar={puedeEditar} />
        </section>
      ))}
      {!grupos.length && <div className="card p-6 text-center text-ink-2">✓ No hay posibles errores por revisar.</div>}
    </div>
  );
}
