-- =====================================================================
-- Versión 2 del CRM
--  * Etapas simplificadas (5): identificado, evaluacion, acompanamiento, decision, aterrizado
--  * Inversiones aterrizadas reportadas sin interés previo (origen_registro)
--  * Documentos por interés y por notice (fichas, notices, anexos, cartas) con copia propia
--  * Directorio de contactos (varios por organización) y personas clave por interés
--  * Copias (CC) en los notices
--  * Resumen ejecutivo por interés
--  * Ajustes editables (pesos de la prioridad)
-- =====================================================================

-- ---------- 1) Etapas simplificadas ----------
drop view if exists interest_summary;
drop function if exists public.cambiar_etapa(uuid, etapa, estatus_interes, text);
drop function if exists public.cambiar_etapa_sistema(uuid, etapa, estatus_interes, text, uuid);

create type etapa_v2 as enum ('identificado', 'evaluacion', 'acompanamiento', 'decision', 'aterrizado');

create or replace function pg_temp.etapa_nueva(t text) returns etapa_v2 language sql immutable as $$
  select (case t
    when 'recibido' then 'identificado' when 'deteccion' then 'identificado'
    when 'diagnostico' then 'evaluacion'
    when 'vinculacion' then 'acompanamiento' when 'facilitacion' then 'acompanamiento'
    when 'decision' then 'decision'
    when 'concretado' then 'aterrizado' when 'postinversion' then 'aterrizado'
    else null end)::etapa_v2
$$;

alter table interests alter column etapa drop default;
alter table interests alter column etapa type etapa_v2 using pg_temp.etapa_nueva(etapa::text);
alter table interests alter column etapa set default 'identificado';
alter table stage_history alter column etapa_anterior type etapa_v2 using pg_temp.etapa_nueva(etapa_anterior::text);
alter table stage_history alter column etapa_nueva type etapa_v2 using pg_temp.etapa_nueva(etapa_nueva::text);
drop type etapa;
alter type etapa_v2 rename to etapa;

create or replace function public.cambiar_etapa(
  p_interest uuid, p_etapa etapa, p_estatus estatus_interes, p_motivo text
) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not public.can_edit() then
    raise exception 'Sin permiso para editar';
  end if;
  perform set_config('crm.motivo', coalesce(p_motivo, ''), true);
  update interests
     set etapa = coalesce(p_etapa, etapa),
         estatus = coalesce(p_estatus, estatus),
         motivo_cierre = case when coalesce(p_estatus, estatus) = 'activo' then null
                              else coalesce(p_motivo, motivo_cierre) end,
         updated_by = public.current_member_id()
   where id = p_interest;
end $$;

create or replace function public.cambiar_etapa_sistema(
  p_interest uuid, p_etapa etapa, p_estatus estatus_interes, p_motivo text, p_member uuid
) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('crm.motivo', coalesce(p_motivo, ''), true);
  perform set_config('crm.member', coalesce(p_member::text, ''), true);
  update interests
     set etapa = coalesce(p_etapa, etapa),
         estatus = coalesce(p_estatus, estatus),
         motivo_cierre = case when coalesce(p_estatus, estatus) = 'activo' then null else motivo_cierre end,
         updated_by = p_member
   where id = p_interest;
end $$;
revoke all on function public.cambiar_etapa_sistema(uuid, etapa, estatus_interes, text, uuid) from public, anon, authenticated;
grant execute on function public.cambiar_etapa_sistema(uuid, etapa, estatus_interes, text, uuid) to service_role;

-- ---------- 2) Inversiones aterrizadas y resumen ejecutivo ----------
alter table interests add column if not exists origen_registro text not null default 'interes'
  check (origen_registro in ('interes', 'aterrizaje'));
comment on column interests.origen_registro is
  'interes: la RME lo reportó como interés de inversión; aterrizaje: se reportó directamente como inversión concretada';
alter table interests add column if not exists monto_aterrizado_usd numeric(16,2);
alter table interests add column if not exists fecha_aterrizaje date;
alter table interests add column if not exists resumen_ejecutivo text;
alter table interests add column if not exists resumen_actualizado_at timestamptz;

-- ---------- 3) Copias en los notices ----------
alter table notices add column if not exists cc text;

-- ---------- 4) Documentos ----------
create table if not exists documentos (
  id uuid primary key default gen_random_uuid(),
  interest_id uuid references interests(id) on delete cascade,
  notice_id uuid references notices(id) on delete cascade,
  categoria text not null default 'anexo' check (categoria in ('ficha', 'notice', 'anexo', 'carta', 'correo', 'otro')),
  nombre text not null,
  path text,                -- copia en el almacenamiento del CRM (null mientras no se importa)
  drive_id text,            -- archivo de Google Drive de origen
  drive_url text,
  tipo text,
  tamano integer,
  created_by uuid references team_members(id),
  created_at timestamptz not null default now()
);
create unique index if not exists documentos_drive_notice_uq on documentos (drive_id, coalesce(notice_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(interest_id, '00000000-0000-0000-0000-000000000000'::uuid)) where drive_id is not null;
create index if not exists documentos_interest_idx on documentos (interest_id);
create index if not exists documentos_notice_idx on documentos (notice_id);
create index if not exists documentos_drive_idx on documentos (drive_id);

alter table documentos enable row level security;
create policy "documentos_select" on documentos for select to authenticated using (public.is_member());
create policy "documentos_insert" on documentos for insert to authenticated with check (public.can_edit());
create policy "documentos_update" on documentos for update to authenticated using (public.can_edit()) with check (public.can_edit());
create policy "documentos_delete" on documentos for delete to authenticated using (public.can_edit());

-- Los anexos que ya existían pasan a la nueva tabla
insert into documentos (notice_id, interest_id, categoria, nombre, path, tipo, tamano, created_at)
select nf.notice_id,
       (select ni.interest_id from notice_interests ni where ni.notice_id = nf.notice_id limit 1),
       case when nf.nombre ilike 'correo-original.eml' then 'correo' else 'anexo' end,
       nf.nombre, nf.path, nf.tipo, nf.tamano, nf.created_at
from notice_files nf;
drop table notice_files;

-- ---------- 5) Directorio de contactos (varios por organización) ----------
create table if not exists contactos (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references actors(id) on delete cascade,
  nombre text not null,
  puesto text,
  correo text,
  telefono text,
  notas text,               -- p. ej. qué tipo de comunicaciones se le envían
  created_at timestamptz not null default now()
);
create index if not exists contactos_actor_idx on contactos (actor_id);
create unique index if not exists contactos_correo_uq on contactos (lower(correo)) where correo is not null;
alter table contactos enable row level security;
create policy "contactos_select" on contactos for select to authenticated using (public.is_member());
create policy "contactos_insert" on contactos for insert to authenticated with check (public.can_edit());
create policy "contactos_update" on contactos for update to authenticated using (public.can_edit()) with check (public.can_edit());
create policy "contactos_delete" on contactos for delete to authenticated using (public.can_edit());

-- ---------- 6) Personas clave de cada interés ----------
create table if not exists personas (
  id uuid primary key default gen_random_uuid(),
  interest_id uuid not null references interests(id) on delete cascade,
  nombre text not null,
  organizacion text,
  cargo text,
  correo text,
  telefono text,
  notas text,
  fuente_notice_id uuid references notices(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists personas_interes_nombre_uq on personas (interest_id, lower(nombre));
alter table personas enable row level security;
create policy "personas_select" on personas for select to authenticated using (public.is_member());
create policy "personas_insert" on personas for insert to authenticated with check (public.can_edit());
create policy "personas_update" on personas for update to authenticated using (public.can_edit()) with check (public.can_edit());
create policy "personas_delete" on personas for delete to authenticated using (public.can_edit());

-- ---------- 7) Ajustes editables ----------
create table if not exists ajustes (
  clave text primary key,
  valor jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references team_members(id)
);
alter table ajustes enable row level security;
create policy "ajustes_select" on ajustes for select to authenticated using (public.is_member());
create policy "ajustes_admin" on ajustes for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- 8) Vista de resumen ----------
create or replace view interest_summary with (security_invoker = true) as
with ult as (
  select distinct on (ni.interest_id)
    ni.interest_id, n.id as notice_id, n.numero, n.fecha, n.direccion, n.canal, n.resumen, n.remitente, n.destinatarios, n.cc
  from notice_interests ni
  join notices n on n.id = ni.notice_id
  where n.direccion <> 'interno'
  order by ni.interest_id, n.fecha desc nulls last, n.created_at desc
),
cnt as (
  select ni.interest_id,
         count(*) as total_notices,
         count(*) filter (where n.direccion = 'saliente') as notices_salientes,
         max(n.fecha) filter (where n.direccion = 'saliente') as ultima_salida,
         max(n.fecha) filter (where n.direccion = 'entrante') as ultima_entrada,
         max(n.fecha) as ultima_fecha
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
  coalesce(docs.documentos, 0) as documentos
from interests i
left join actors a on a.id = i.rme_id
left join team_members tm on tm.id = i.responsable_id
left join ult on ult.interest_id = i.id
left join cnt on cnt.interest_id = i.id
left join ges on ges.interest_id = i.id
left join tar on tar.interest_id = i.id
left join docs on docs.interest_id = i.id;

-- ---------- 9) Importación de archivos de Google Drive ----------
alter table documentos add column if not exists drive_error text;
alter table interests add column if not exists carpeta_revisada_at timestamptz;
