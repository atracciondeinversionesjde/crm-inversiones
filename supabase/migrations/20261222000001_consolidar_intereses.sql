-- =====================================================================
-- Consolidar intereses duplicados.
-- consolidar_intereses(destino, origen, motivo) pasa todo lo del interés "origen"
-- al "destino" y borra el origen, en una sola transacción. Cada consolidación queda
-- registrada en `consolidaciones` con un respaldo completo del interés absorbido.
-- =====================================================================

create table if not exists consolidaciones (
  id uuid primary key default gen_random_uuid(),
  destino_id uuid not null references interests(id) on delete cascade,
  origen_id uuid not null,
  origen_ref text not null,
  origen_nombre text not null,
  motivo text,
  respaldo jsonb not null,   -- fila completa del interés absorbido y lo que tenía ligado
  resultado jsonb not null,  -- qué se movió y qué campos se llenaron
  hecho_por uuid references team_members(id) on delete set null,
  hecho_at timestamptz not null default now()
);
create index if not exists consolidaciones_destino_idx on consolidaciones (destino_id, hecho_at desc);

alter table consolidaciones enable row level security;
drop policy if exists "consolidaciones_select" on consolidaciones;
create policy "consolidaciones_select" on consolidaciones for select to authenticated using (public.is_member());
-- Sin políticas de escritura: solo la función escribe.

create or replace function public.consolidar_intereses(p_destino uuid, p_origen uuid, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  d interests%rowtype;
  o interests%rowtype;
  yo uuid := public.current_member_id();
  ini text;
  respaldo jsonb;
  llenados text[] := '{}';
  n_notices int; n_docs int; n_gest int; n_tareas int; n_pers int; n_pers_dup int; n_borr int; n_etapas int;
  etapa_final etapa;
  estatus_final estatus_interes;
  nota text;
begin
  if not public.can_edit() then
    raise exception 'Solo los editores pueden consolidar intereses.';
  end if;
  if p_destino = p_origen then
    raise exception 'Elige dos intereses distintos.';
  end if;
  select * into d from interests where id = p_destino for update;
  select * into o from interests where id = p_origen for update;
  if d.id is null or o.id is null then
    raise exception 'No se encontró alguno de los dos intereses.';
  end if;
  select iniciales into ini from team_members where id = yo;

  respaldo := jsonb_build_object(
    'interes', to_jsonb(o),
    'notices', (select coalesce(jsonb_agg(notice_id), '[]') from notice_interests where interest_id = o.id),
    'documentos', (select coalesce(jsonb_agg(id), '[]') from documentos where interest_id = o.id),
    'gestiones', (select coalesce(jsonb_agg(to_jsonb(g)), '[]') from gestiones g where interest_id = o.id),
    'tareas', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from tasks t where interest_id = o.id),
    'personas', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from personas p where interest_id = o.id),
    'historial_etapas', (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from stage_history s where interest_id = o.id)
  );

  -- Comunicaciones: se ligan al destino (sin duplicar las que ya compartían)
  insert into notice_interests (notice_id, interest_id)
    select notice_id, d.id from notice_interests where interest_id = o.id
    on conflict do nothing;
  get diagnostics n_notices = row_count;

  update documentos set interest_id = d.id where interest_id = o.id;
  get diagnostics n_docs = row_count;
  update gestiones set interest_id = d.id where interest_id = o.id;
  get diagnostics n_gest = row_count;
  update tasks set interest_id = d.id where interest_id = o.id;
  get diagnostics n_tareas = row_count;
  update drafts set interest_id = d.id where interest_id = o.id;
  get diagnostics n_borr = row_count;
  update inbox_items set interest_id = d.id where interest_id = o.id;

  -- Personas: solo las que no estén ya en el destino (mismo correo o mismo nombre)
  update personas p set interest_id = d.id
  where p.interest_id = o.id
    and not exists (
      select 1 from personas q
      where q.interest_id = d.id
        and ((p.correo is not null and lower(q.correo) = lower(p.correo)) or lower(trim(q.nombre)) = lower(trim(p.nombre)))
    );
  get diagnostics n_pers = row_count;
  select count(*) into n_pers_dup from personas where interest_id = o.id;

  -- El historial de etapas del origen se conserva, marcado con su referencia
  update stage_history set interest_id = d.id,
    motivo = concat_ws(' · ', nullif(motivo, ''), 'Historial de ' || o.ref_inicial)
  where interest_id = o.id;
  get diagnostics n_etapas = row_count;

  -- Ligas guardadas en «Pregúntale al CRM»
  update consultas c set intereses = (
    select jsonb_agg(case when e ->> 'id' = o.id::text
                          then e || jsonb_build_object('id', d.id::text, 'ref', d.ref_inicial, 'nombre', d.nombre)
                          else e end)
    from jsonb_array_elements(c.intereses) e)
  where c.intereses::text like '%' || o.id::text || '%';

  -- Datos: se conservan los del destino y se llenan los vacíos con los del origen
  if d.pais is null and o.pais is not null then llenados := array_append(llenados, 'pais'); end if;
  if d.sector is null and o.sector is not null then llenados := array_append(llenados, 'sector'); end if;
  if d.tipo_inversionista is null and o.tipo_inversionista is not null then llenados := array_append(llenados, 'tipo_inversionista'); end if;
  if d.rme_id is null and o.rme_id is not null then llenados := array_append(llenados, 'rme'); end if;
  if d.monto_usd is null and o.monto_usd is not null then llenados := array_append(llenados, 'monto_usd'); end if;
  if d.empleos is null and o.empleos is not null then llenados := array_append(llenados, 'empleos'); end if;
  if d.descripcion_corta is null and o.descripcion_corta is not null then llenados := array_append(llenados, 'descripcion_corta'); end if;
  if d.descripcion is null and o.descripcion is not null then llenados := array_append(llenados, 'descripcion'); end if;
  if d.necesidades is null and o.necesidades is not null then llenados := array_append(llenados, 'necesidades'); end if;
  if d.ficha_url is null and o.ficha_url is not null then llenados := array_append(llenados, 'ficha_url'); end if;
  if d.carpeta_url is null and o.carpeta_url is not null then llenados := array_append(llenados, 'carpeta_url'); end if;
  if d.proxima_fecha is null and o.proxima_fecha is not null then llenados := array_append(llenados, 'proxima_fecha'); end if;
  if d.prioridad_manual is null and o.prioridad_manual is not null then llenados := array_append(llenados, 'prioridad_manual'); end if;
  if d.pipe_registro = 'no_registrado' and o.pipe_registro <> 'no_registrado' then llenados := array_append(llenados, 'pipe_registro'); end if;
  if not d.plan_mexico and o.plan_mexico then llenados := array_append(llenados, 'plan_mexico'); end if;
  if not (o.estados_destino <@ d.estados_destino) then llenados := array_append(llenados, 'estados_destino'); end if;
  if not (o.tipos_inversion <@ d.tipos_inversion) then llenados := array_append(llenados, 'tipos_inversion'); end if;

  -- Etapa: la más avanzada. Estatus: activo si cualquiera de los dos lo está.
  etapa_final := greatest(d.etapa, o.etapa);
  estatus_final := case when 'activo' in (d.estatus, o.estatus) then 'activo'::estatus_interes else d.estatus end;

  nota := format('Consolidado el %s con %s (%s)%s%s.',
    to_char(now() at time zone 'America/Mexico_City', 'DD/MM/YYYY'), o.nombre, o.ref_inicial,
    case when ini is not null then ' por ' || ini else '' end,
    case when nullif(trim(p_motivo), '') is not null then '. Motivo: ' || trim(p_motivo) else '' end);

  perform set_config('crm.motivo', 'Consolidación con ' || o.ref_inicial, true);
  update interests set
    pais = coalesce(d.pais, o.pais),
    sector = coalesce(d.sector, o.sector),
    tipo_inversionista = coalesce(d.tipo_inversionista, o.tipo_inversionista),
    rme_id = coalesce(d.rme_id, o.rme_id),
    fecha_inicio = least(d.fecha_inicio, o.fecha_inicio),
    monto_usd = coalesce(d.monto_usd, o.monto_usd),
    empleos = coalesce(d.empleos, o.empleos),
    monto_aterrizado_usd = coalesce(d.monto_aterrizado_usd, o.monto_aterrizado_usd),
    fecha_aterrizaje = coalesce(d.fecha_aterrizaje, o.fecha_aterrizaje),
    prioridad_manual = coalesce(d.prioridad_manual, o.prioridad_manual),
    plan_mexico = d.plan_mexico or o.plan_mexico,
    pipe_registro = case when d.pipe_registro = 'no_registrado' then o.pipe_registro else d.pipe_registro end,
    pipeable = coalesce(d.pipeable, o.pipeable),
    descripcion_corta = coalesce(d.descripcion_corta, o.descripcion_corta),
    descripcion = coalesce(d.descripcion, o.descripcion),
    necesidades = coalesce(d.necesidades, o.necesidades),
    ficha_url = coalesce(d.ficha_url, o.ficha_url),
    carpeta_url = coalesce(d.carpeta_url, o.carpeta_url),
    carpeta_revisada_at = case when d.carpeta_url is null then o.carpeta_revisada_at else d.carpeta_revisada_at end,
    responsable_id = coalesce(d.responsable_id, o.responsable_id),
    proxima_fecha = case when d.proxima_fecha is null then o.proxima_fecha else d.proxima_fecha end,
    proxima_fecha_motivo = case when d.proxima_fecha is null then o.proxima_fecha_motivo else d.proxima_fecha_motivo end,
    estados_destino = array(select distinct unnest(d.estados_destino || o.estados_destino)),
    tipos_inversion = array(select distinct unnest(d.tipos_inversion || o.tipos_inversion)),
    etapa = etapa_final,
    estatus = estatus_final,
    motivo_cierre = case when estatus_final = 'activo' then null else coalesce(d.motivo_cierre, o.motivo_cierre) end,
    notas_internas = concat_ws(E'\n\n', d.notas_internas, case when o.notas_internas is not null then 'Notas de ' || o.ref_inicial || ': ' || o.notas_internas end, nota),
    updated_by = yo
  where id = d.id;
  perform set_config('crm.motivo', '', true);

  insert into consolidaciones (destino_id, origen_id, origen_ref, origen_nombre, motivo, respaldo, resultado, hecho_por)
  values (d.id, o.id, o.ref_inicial, o.nombre, nullif(trim(p_motivo), ''), respaldo,
    jsonb_build_object('notices', n_notices, 'documentos', n_docs, 'gestiones', n_gest, 'tareas', n_tareas,
                       'personas', n_pers, 'personas_repetidas', n_pers_dup, 'borradores', n_borr,
                       'historial_etapas', n_etapas, 'campos_llenados', to_jsonb(llenados),
                       'etapa', case when etapa_final <> d.etapa then jsonb_build_object('de', d.etapa, 'a', etapa_final) end,
                       'estatus', case when estatus_final <> d.estatus then jsonb_build_object('de', d.estatus, 'a', estatus_final) end),
    yo);

  delete from interests where id = o.id;

  return (select resultado from consolidaciones where destino_id = d.id order by hecho_at desc limit 1);
end $$;

revoke execute on function public.consolidar_intereses(uuid, uuid, text) from public, anon;
grant execute on function public.consolidar_intereses(uuid, uuid, text) to authenticated;
