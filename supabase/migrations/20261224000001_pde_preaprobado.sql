-- PDE: pre-aprobación y rechazo, con historial.
-- El PDE se publica cada 2-3 meses. Cuando el equipo aprueba un interés (o una inversión aterrizada con carta)
-- y lo envía a la persona que lo registra, el CRM lo marca «pre-aprobado»; en el corte de cada edición
-- publicada pasa a «registrado» o a «rechazado» (con motivo: fuera de periodo, ficha mal llenada, etc.).
--   Interés (pipe_registro):        no_registrado → preaprobado → aprobado (registrado) | rechazado
--   Aterrizada (reconocimiento):    sin_carta → carta → preaprobado → registrado_pde | rechazado
alter table interests drop constraint if exists interests_pipe_registro_check;
alter table interests add constraint interests_pipe_registro_check
  check (pipe_registro in ('no_registrado', 'preaprobado', 'aprobado', 'rechazado'));
alter table interests drop constraint if exists interests_reconocimiento_check;
alter table interests add constraint interests_reconocimiento_check
  check (reconocimiento in ('sin_carta', 'carta', 'preaprobado', 'registrado_pde', 'rechazado'));

alter table interests add column if not exists pde_desde timestamptz;   -- último cambio de estado en el PDE
alter table interests add column if not exists pde_motivo text;         -- motivo del rechazo vigente
alter table interests add column if not exists pde_edicion text;        -- edición del PDE en que se registró

create table if not exists pde_movimientos (
  id uuid primary key default gen_random_uuid(),
  interest_id uuid not null references interests(id) on delete cascade,
  via text not null check (via in ('interes', 'aterrizada')),
  de text,
  a text not null,
  motivo text,
  edicion text,
  inbox_item_id uuid references inbox_items(id) on delete set null,
  member_id uuid references team_members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists pde_movimientos_interes_idx on pde_movimientos (interest_id, created_at desc);
alter table pde_movimientos enable row level security;
drop policy if exists "pde_movimientos_select" on pde_movimientos;
create policy "pde_movimientos_select" on pde_movimientos for select to authenticated using (public.is_member());
grant select on pde_movimientos to authenticated;

-- Todo cambio de estado en el PDE queda en el historial (venga de la ficha, de un correo, del corte o de una carta)
create or replace function public.log_pde() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_member uuid := coalesce(public.current_member_id(), nullif(current_setting('crm.member', true), '')::uuid);
  v_motivo text := nullif(current_setting('crm.motivo', true), '');
  v_edicion text := nullif(current_setting('crm.pde_edicion', true), '');
  v_inbox uuid := nullif(current_setting('crm.pde_inbox', true), '')::uuid;
begin
  if new.pipe_registro is distinct from old.pipe_registro then
    insert into pde_movimientos (interest_id, via, de, a, motivo, edicion, inbox_item_id, member_id)
    values (new.id, 'interes', old.pipe_registro, new.pipe_registro, v_motivo, v_edicion, v_inbox, v_member);
    new.pde_desde := now();
  end if;
  if new.reconocimiento is distinct from old.reconocimiento and old.reconocimiento is not null and new.reconocimiento is not null then
    insert into pde_movimientos (interest_id, via, de, a, motivo, edicion, inbox_item_id, member_id)
    values (new.id, 'aterrizada', old.reconocimiento, new.reconocimiento, v_motivo, v_edicion, v_inbox, v_member);
    new.pde_desde := now();
  end if;
  return new;
end $$;
drop trigger if exists interests_log_pde on interests;
create trigger interests_log_pde before update of pipe_registro, reconocimiento on interests
  for each row execute function public.log_pde();

-- Cambiar el estado en el PDE (ficha, correo, corte). p_via: 'interes' | 'aterrizada'.
create or replace function public.cambiar_pde(
  p_interest uuid, p_via text, p_estado text,
  p_motivo text default null, p_edicion text default null, p_inbox uuid default null, p_member uuid default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_member uuid := public.current_member_id();
  v_de text;
begin
  if v_member is null then
    if coalesce(auth.role(), '') <> 'service_role' then raise exception 'No autorizado'; end if;
    v_member := p_member;
  elsif not public.can_edit() then
    raise exception 'Tu usuario es de solo lectura.';
  end if;
  perform set_config('crm.motivo', coalesce(p_motivo, ''), true);
  perform set_config('crm.pde_edicion', coalesce(p_edicion, ''), true);
  perform set_config('crm.pde_inbox', coalesce(p_inbox::text, ''), true);
  perform set_config('crm.member', coalesce(v_member::text, ''), true);
  if p_via = 'interes' then
    select pipe_registro into v_de from interests where id = p_interest for update;
    update interests set
      pipe_registro = p_estado,
      pde_motivo = case when p_estado = 'rechazado' then p_motivo else null end,
      pde_edicion = case when p_estado = 'aprobado' then coalesce(p_edicion, pde_edicion) else pde_edicion end,
      updated_by = coalesce(v_member, updated_by)
    where id = p_interest;
  elsif p_via = 'aterrizada' then
    select reconocimiento into v_de from interests where id = p_interest for update;
    update interests set
      reconocimiento = p_estado,
      pde_motivo = case when p_estado = 'rechazado' then p_motivo else null end,
      pde_edicion = case when p_estado = 'registrado_pde' then coalesce(p_edicion, pde_edicion) else pde_edicion end,
      updated_by = coalesce(v_member, updated_by)
    where id = p_interest;
  else
    raise exception 'Vía inválida: %', p_via;
  end if;
  return v_de;
end $$;
revoke all on function public.cambiar_pde(uuid, text, text, text, text, uuid, uuid) from public, anon;
grant execute on function public.cambiar_pde(uuid, text, text, text, text, uuid, uuid) to authenticated, service_role;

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
  select interest_id, count(*) as documentos, count(*) filter (where categoria = 'carta') as cartas
  from documentos where interest_id is not null group by interest_id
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
  cnt.ultimo_hito_fecha,
  coalesce(docs.cartas, 0) as cartas
from interests i
left join actors a on a.id = i.rme_id
left join team_members tm on tm.id = i.responsable_id
left join ult on ult.interest_id = i.id
left join cnt on cnt.interest_id = i.id
left join ges on ges.interest_id = i.id
left join tar on tar.interest_id = i.id
left join docs on docs.interest_id = i.id;
grant select on interest_summary to authenticated;
