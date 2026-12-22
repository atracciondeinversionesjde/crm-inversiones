-- =====================================================================
-- Actividad derivada de las gestiones de la JDE
--  * notices.sin_accion: lo recibido que solo informa y no requiere acción de la JDE
--  * notices.hito: logros del acompañamiento (contacto, reunión, visita, propuesta…)
--  * gestion_resultados: qué comunicaciones resultaron de cada gestión; al ligar una,
--    la gestión se da por respondida
--  * El turno ("a quién le toca") solo considera lo que la JDE recibe o envía
-- =====================================================================

alter table notices add column if not exists sin_accion boolean not null default false;
alter table notices add column if not exists hito text;
alter table notices drop constraint if exists notices_hito_check;
alter table notices add constraint notices_hito_check check (hito in (
  'contacto', 'reunion_agendada', 'reunion_realizada', 'visita', 'info_empresa', 'propuesta', 'decision_empresa'));
create index if not exists notices_hito_idx on notices (fecha desc) where hito is not null;

create table if not exists gestion_resultados (
  gestion_id uuid not null references gestiones(id) on delete cascade,
  notice_id uuid not null references notices(id) on delete cascade,
  created_by uuid references team_members(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (gestion_id, notice_id)
);
create index if not exists gestion_resultados_notice_idx on gestion_resultados (notice_id);
alter table gestion_resultados enable row level security;
drop policy if exists "gestion_resultados_select" on gestion_resultados;
drop policy if exists "gestion_resultados_insert" on gestion_resultados;
drop policy if exists "gestion_resultados_delete" on gestion_resultados;
create policy "gestion_resultados_select" on gestion_resultados for select to authenticated using (public.is_member());
create policy "gestion_resultados_insert" on gestion_resultados for insert to authenticated with check (public.can_edit());
create policy "gestion_resultados_delete" on gestion_resultados for delete to authenticated using (public.can_edit());

-- Al ligar un resultado, la gestión abierta pasa a respondida (con la fecha del resultado)
create or replace function public.gestion_con_resultado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update gestiones g set
    estatus = case when g.estatus in ('pendiente', 'enviada', 'sin_respuesta') then 'respondida'::estatus_gestion else g.estatus end,
    fecha_respuesta = coalesce(g.fecha_respuesta, n.fecha, current_date),
    notice_respuesta_id = coalesce(g.notice_respuesta_id, n.id)
  from notices n
  where g.id = new.gestion_id and n.id = new.notice_id;
  return new;
end $$;
drop trigger if exists gestion_resultados_respondida on gestion_resultados;
create trigger gestion_resultados_respondida after insert on gestion_resultados
  for each row execute function public.gestion_con_resultado();

-- El historial de ediciones también registra estos campos
create or replace function public.registrar_edicion_notice() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  campos text[] := array['numero', 'fecha', 'canal', 'direccion', 'remitente', 'destinatarios', 'cc', 'asunto', 'resumen', 'refs', 'drive_url', 'sin_accion', 'hito'];
  c text;
  viejo jsonb := to_jsonb(old);
  nuevo jsonb := to_jsonb(new);
  cambios jsonb := '{}'::jsonb;
begin
  foreach c in array campos loop
    if (viejo -> c) is distinct from (nuevo -> c) then
      cambios := cambios || jsonb_build_object(c, jsonb_build_object('antes', viejo -> c, 'despues', nuevo -> c));
    end if;
  end loop;
  if cambios <> '{}'::jsonb then
    insert into notice_ediciones (notice_id, editado_por, motivo, cambios)
    values (new.id, public.current_member_id(), nullif(trim(current_setting('crm.motivo', true)), ''), cambios);
  end if;
  return new;
end $$;

create or replace function public.editar_notice(p_id uuid, p_datos jsonb, p_motivo text default null)
returns void language plpgsql security invoker set search_path = public as $$
begin
  perform set_config('crm.motivo', coalesce(p_motivo, ''), true);
  update notices set
    numero        = case when p_datos ? 'numero' then p_datos ->> 'numero' else numero end,
    fecha         = case when p_datos ? 'fecha' then (p_datos ->> 'fecha')::date else fecha end,
    canal         = case when p_datos ? 'canal' then (p_datos ->> 'canal')::canal_notice else canal end,
    direccion     = case when p_datos ? 'direccion' then (p_datos ->> 'direccion')::direccion_notice else direccion end,
    remitente     = case when p_datos ? 'remitente' then p_datos ->> 'remitente' else remitente end,
    destinatarios = case when p_datos ? 'destinatarios' then p_datos ->> 'destinatarios' else destinatarios end,
    cc            = case when p_datos ? 'cc' then p_datos ->> 'cc' else cc end,
    asunto        = case when p_datos ? 'asunto' then p_datos ->> 'asunto' else asunto end,
    resumen       = case when p_datos ? 'resumen' then p_datos ->> 'resumen' else resumen end,
    refs          = case when p_datos ? 'refs' then coalesce(array(select jsonb_array_elements_text(p_datos -> 'refs')), '{}') else refs end,
    drive_url     = case when p_datos ? 'drive_url' then p_datos ->> 'drive_url' else drive_url end,
    sin_accion    = case when p_datos ? 'sin_accion' then coalesce((p_datos ->> 'sin_accion')::boolean, false) else sin_accion end,
    hito          = case when p_datos ? 'hito' then nullif(p_datos ->> 'hito', '') else hito end
  where id = p_id;
  if not found then
    raise exception 'No se encontró el registro o no tienes permiso para editarlo.';
  end if;
  perform set_config('crm.motivo', '', true);
end $$;

-- ---------- Vista de resumen: turno solo con lo recibido/enviado por la JDE ----------
drop view if exists interest_summary;
create view interest_summary with (security_invoker = true) as
with ult as (
  select distinct on (ni.interest_id)
    ni.interest_id, n.id as notice_id, n.numero, n.fecha, n.direccion, n.canal, n.resumen, n.remitente, n.destinatarios, n.cc, n.sin_accion
  from notice_interests ni
  join notices n on n.id = ni.notice_id
  where n.direccion in ('entrante', 'saliente')
  order by ni.interest_id, n.fecha desc nulls last, n.created_at desc
),
cnt as (
  select ni.interest_id,
         count(*) as total_notices,
         count(*) filter (where n.direccion = 'saliente') as notices_salientes,
         max(n.fecha) filter (where n.direccion = 'saliente') as ultima_salida,
         max(n.fecha) filter (where n.direccion = 'entrante') as ultima_entrada,
         max(n.fecha) as ultima_fecha,
         count(*) filter (where n.direccion = 'terceros') as notices_terceros,
         count(*) filter (where n.hito is not null) as total_hitos,
         max(n.fecha) filter (where n.hito is not null) as ultimo_hito_fecha
  from notice_interests ni join notices n on n.id = ni.notice_id
  group by ni.interest_id
),
ges as (
  select interest_id,
         count(*) filter (where estatus in ('pendiente', 'enviada')) as gestiones_abiertas,
         min(fecha_envio) filter (where estatus = 'enviada') as gestion_mas_antigua
  from gestiones group by interest_id
),
tar as (
  select interest_id,
         count(*) filter (where estatus = 'pendiente') as tareas_pendientes,
         count(*) filter (where estatus = 'pendiente' and fecha_limite < current_date) as tareas_vencidas
  from tasks group by interest_id
),
docs as (
  select interest_id, count(*) as documentos from documentos where interest_id is not null group by interest_id
)
select
  i.*,
  a.nombre as rme_nombre,
  a.region as rme_region,
  tm.iniciales as responsable_iniciales,
  coalesce(cnt.total_notices, 0) as total_notices,
  coalesce(cnt.notices_salientes, 0) as notices_salientes,
  cnt.ultima_salida,
  cnt.ultima_entrada,
  ult.notice_id as ultimo_notice_id,
  ult.numero as ultimo_notice_numero,
  ult.fecha as ultimo_notice_fecha,
  ult.direccion as ultimo_notice_direccion,
  ult.canal as ultimo_notice_canal,
  ult.resumen as ultimo_notice_resumen,
  ult.remitente as ultimo_notice_remitente,
  ult.destinatarios as ultimo_notice_destinatarios,
  ult.cc as ultimo_notice_cc,
  (current_date - coalesce(cnt.ultima_fecha, ult.fecha, i.fecha_inicio)) as dias_sin_novedad,
  coalesce(ges.gestiones_abiertas, 0) as gestiones_abiertas,
  ges.gestion_mas_antigua,
  coalesce(tar.tareas_pendientes, 0) as tareas_pendientes,
  coalesce(tar.tareas_vencidas, 0) as tareas_vencidas,
  coalesce(docs.documentos, 0) as documentos,
  coalesce(ult.sin_accion, false) as ultimo_notice_sin_accion,
  coalesce(cnt.notices_terceros, 0) as notices_terceros,
  coalesce(cnt.total_hitos, 0) as total_hitos,
  cnt.ultimo_hito_fecha
from interests i
left join actors a on a.id = i.rme_id
left join team_members tm on tm.id = i.responsable_id
left join ult on ult.interest_id = i.id
left join cnt on cnt.interest_id = i.id
left join ges on ges.interest_id = i.id
left join tar on tar.interest_id = i.id
left join docs on docs.interest_id = i.id;
grant select on interest_summary to authenticated;
