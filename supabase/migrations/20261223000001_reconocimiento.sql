-- Reconocimiento de la inversión aterrizada en el PDE.
-- Para registrar una inversión aterrizada en el PDE se requiere una carta de reconocimiento
-- (de la empresa o de la SEDECO). Tres estados:
--   registrado_pde: ya quedó registrada en el PDE (con carta)
--   carta:          ya hay carta, falta registrarla en el PDE
--   sin_carta:      todavía no hay carta
alter table interests add column if not exists reconocimiento text
  check (reconocimiento in ('registrado_pde', 'carta', 'sin_carta'));

update interests i set reconocimiento =
  case when exists (select 1 from documentos d where d.interest_id = i.id and d.categoria = 'carta') then 'carta' else 'sin_carta' end
where i.etapa = 'aterrizado' and i.reconocimiento is null;

-- Al subir una carta, el registro pasa solo a «con carta, falta registrar»
create or replace function public.carta_reconocimiento() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.categoria = 'carta' and new.interest_id is not null then
    update interests set reconocimiento = 'carta'
    where id = new.interest_id and coalesce(reconocimiento, 'sin_carta') = 'sin_carta';
  end if;
  return new;
end $$;
drop trigger if exists documentos_carta_reconocimiento on documentos;
create trigger documentos_carta_reconocimiento after insert or update of categoria, interest_id on documentos
  for each row execute function public.carta_reconocimiento();

-- Al aterrizar, se inicializa según haya o no carta
create or replace function public.reconocimiento_al_aterrizar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.etapa = 'aterrizado' and new.reconocimiento is null then
    new.reconocimiento := case when exists (select 1 from documentos d where d.interest_id = new.id and d.categoria = 'carta') then 'carta' else 'sin_carta' end;
  end if;
  return new;
end $$;
drop trigger if exists interests_reconocimiento on interests;
create trigger interests_reconocimiento before insert or update of etapa on interests
  for each row execute function public.reconocimiento_al_aterrizar();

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
