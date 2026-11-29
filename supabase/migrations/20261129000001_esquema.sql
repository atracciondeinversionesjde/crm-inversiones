-- =====================================================================
-- CRM de Intereses de Inversión — Jefatura de Unidad de Diplomacia Económica
-- Esquema base
-- =====================================================================

create extension if not exists pg_trgm;

-- ---------- Tipos ----------
create type etapa as enum (
  'recibido', 'deteccion', 'diagnostico', 'vinculacion',
  'facilitacion', 'decision', 'concretado', 'postinversion'
);
create type estatus_interes as enum ('activo', 'dormido', 'descartado');
create type prioridad as enum ('maxima', 'alta', 'media', 'baja');
create type rol_usuario as enum ('admin', 'editor', 'lector');
create type direccion_notice as enum ('entrante', 'saliente', 'interno');
create type canal_notice as enum ('oficio', 'correo', 'whatsapp', 'llamada', 'videollamada', 'reunion', 'nota');
create type estatus_gestion as enum ('pendiente', 'enviada', 'respondida', 'atendida', 'sin_respuesta', 'cancelada');
create type estatus_tarea as enum ('pendiente', 'hecha', 'cancelada');

-- ---------- Equipo y acceso ----------
create table team_members (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  iniciales text not null unique,
  cargo text,
  rol rol_usuario not null default 'editor',
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

-- Una persona puede entrar con varios correos (personal e institucional)
create table allowed_emails (
  email text primary key check (email = lower(email)),
  member_id uuid not null references team_members(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------- Directorio de actores ----------
-- RMEs, dependencias federales, SEDECOs, cámaras, áreas internas de SRE, etc.
create table actors (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  tipo text not null default 'otro' check (tipo in (
    'embajada', 'consulado', 'oficina', 'interno_sre', 'dependencia_federal',
    'gobierno_estatal', 'camara_asociacion', 'empresa', 'otro'
  )),
  siglas text,
  prefijo_ref text,             -- prefijo de sus notices (p. ej. MBI, LAN, GBR)
  pais text,
  region text,                  -- america_norte | europa | asia_pacifico | africa_medio_oriente | america_latina
  correo text,
  contactos text,
  notas text,
  created_at timestamptz not null default now()
);
create index actors_prefijo_idx on actors (upper(prefijo_ref));

-- Reglas de copia (CC) por región para los notices ECO
create table cc_rules (
  region text primary key,
  descripcion text,
  cc text[] not null default '{}'
);

-- ---------- Intereses de inversión ----------
create table interests (
  id uuid primary key default gen_random_uuid(),
  ref_inicial text not null unique,       -- notice de referencia con el que inició
  nombre text not null,
  fecha_inicio date,
  rme_id uuid references actors(id),
  pais text,
  sector text,
  tipo_inversionista text,
  tipos_inversion text[] not null default '{}',
  etapa etapa not null default 'recibido',
  estatus estatus_interes not null default 'activo',
  motivo_cierre text,
  monto_usd numeric(16,2),
  empleos integer,
  estados_destino text[] not null default '{}',
  prioridad_manual prioridad,
  plan_mexico boolean not null default false,
  pipe_registro text not null default 'no_registrado' check (pipe_registro in ('aprobado', 'rechazado', 'no_registrado')),
  pipeable text,
  descripcion_corta text,
  descripcion text,
  necesidades text,
  ficha_url text,
  carpeta_url text,
  responsable_id uuid references team_members(id),
  proxima_fecha date,               -- visita, reunión o plazo relevante
  proxima_fecha_motivo text,
  notas_internas text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references team_members(id)
);
create index interests_nombre_trgm on interests using gin (nombre gin_trgm_ops);
create index interests_etapa_idx on interests (estatus, etapa);

-- ---------- Notices (bitácora de comunicaciones) ----------
create table notices (
  id uuid primary key default gen_random_uuid(),
  numero text not null,                 -- ECO/2970/2026, VNM-01269, "Mensaje WA 23-07-2026"…
  fecha date,
  canal canal_notice not null default 'oficio',
  direccion direccion_notice not null default 'entrante',
  remitente text,
  destinatarios text,
  asunto text,
  resumen text,
  texto text,                           -- texto completo cuando se tiene
  refs text[] not null default '{}',    -- notices citados en la línea "Ref.:"
  drive_url text,
  archivo_path text,                    -- archivo en Supabase Storage
  origen text not null default 'manual' check (origen in ('importacion', 'manual', 'texto', 'pdf', 'imagen', 'correo')),
  created_by uuid references team_members(id),
  created_at timestamptz not null default now()
);
create index notices_numero_idx on notices (upper(numero));
create index notices_fecha_idx on notices (fecha desc);
create index notices_refs_idx on notices using gin (refs);

-- Un notice puede tratar varios intereses (p. ej. ISR0537) y viceversa
create table notice_interests (
  notice_id uuid not null references notices(id) on delete cascade,
  interest_id uuid not null references interests(id) on delete cascade,
  primary key (notice_id, interest_id)
);
create index notice_interests_interest_idx on notice_interests (interest_id);

-- ---------- Gestiones de vinculación ----------
create table gestiones (
  id uuid primary key default gen_random_uuid(),
  interest_id uuid not null references interests(id) on delete cascade,
  actor text not null,                   -- DGCP, AMSDE, SE, SEDECO Puebla, CANIETI…
  actor_id uuid references actors(id),
  descripcion text,
  notice_salida_id uuid references notices(id) on delete set null,
  notice_respuesta_id uuid references notices(id) on delete set null,
  fecha_envio date,
  fecha_respuesta date,
  estatus estatus_gestion not null default 'enviada',
  notas text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index gestiones_interest_idx on gestiones (interest_id);

-- ---------- Tareas ----------
create table tasks (
  id uuid primary key default gen_random_uuid(),
  interest_id uuid references interests(id) on delete cascade,
  titulo text not null,
  detalle text,
  responsable_id uuid references team_members(id),
  fecha_limite date,
  estatus estatus_tarea not null default 'pendiente',
  origen text not null default 'manual' check (origen in ('manual', 'sugerida', 'importada')),
  created_by uuid references team_members(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index tasks_interest_idx on tasks (interest_id);
create index tasks_estatus_idx on tasks (estatus, fecha_limite);

-- ---------- Historial de etapa/estatus ----------
create table stage_history (
  id uuid primary key default gen_random_uuid(),
  interest_id uuid not null references interests(id) on delete cascade,
  etapa_anterior etapa,
  etapa_nueva etapa,
  estatus_anterior estatus_interes,
  estatus_nuevo estatus_interes,
  motivo text,
  changed_by uuid references team_members(id),
  changed_at timestamptz not null default now()
);
create index stage_history_interest_idx on stage_history (interest_id, changed_at desc);

-- ---------- Bandeja de captura (texto, PDF, imágenes, correos) ----------
create table inbox_items (
  id uuid primary key default gen_random_uuid(),
  origen text not null check (origen in ('texto', 'pdf', 'imagen', 'correo')),
  texto text,
  archivos jsonb not null default '[]',   -- [{path, nombre, tipo}]
  extraccion jsonb,                        -- resultado de la IA
  estatus text not null default 'pendiente' check (estatus in ('pendiente', 'procesado', 'descartado', 'error')),
  error text,
  interest_id uuid references interests(id) on delete set null,
  remitente_correo text,
  created_by uuid references team_members(id),
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

-- ---------- Borradores de notices ----------
create table drafts (
  id uuid primary key default gen_random_uuid(),
  interest_id uuid references interests(id) on delete cascade,
  tipo text not null,
  para text,
  cc text,
  asunto text,
  cuerpo text,
  instrucciones text,
  created_by uuid references team_members(id),
  created_at timestamptz not null default now()
);

-- ---------- Ejemplos de estilo (ECO reales) para los borradores ----------
create table eco_examples (
  id uuid primary key default gen_random_uuid(),
  tipo text not null,
  numero text,
  asunto text,
  texto text not null,
  created_at timestamptz not null default now()
);

-- ---------- Biblioteca de recursos reutilizables ----------
create table resources (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  descripcion text,
  url text,
  contacto text,
  etiquetas text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- ---------- Catálogos editables ----------
create table catalog_values (
  catalogo text not null,      -- sector | tipo_inversionista | tipo_inversion | motivo_cierre
  valor text not null,
  orden integer not null default 0,
  primary key (catalogo, valor)
);

-- =====================================================================
-- Funciones de apoyo
-- =====================================================================

create or replace function public.current_member_id() returns uuid
language sql stable security definer set search_path = public as $$
  select tm.id
  from allowed_emails ae
  join team_members tm on tm.id = ae.member_id
  where ae.email = lower(coalesce(auth.jwt() ->> 'email', ''))
    and tm.activo
  limit 1;
$$;

create or replace function public.current_role_name() returns rol_usuario
language sql stable security definer set search_path = public as $$
  select tm.rol
  from allowed_emails ae
  join team_members tm on tm.id = ae.member_id
  where ae.email = lower(coalesce(auth.jwt() ->> 'email', ''))
    and tm.activo
  limit 1;
$$;

create or replace function public.is_member() returns boolean
language sql stable as $$ select public.current_member_id() is not null $$;

create or replace function public.can_edit() returns boolean
language sql stable as $$ select coalesce(public.current_role_name() in ('admin', 'editor'), false) $$;

create or replace function public.is_admin() returns boolean
language sql stable as $$ select coalesce(public.current_role_name() = 'admin', false) $$;

-- ¿El correo puede iniciar sesión? (se llama antes de enviar el código)
create or replace function public.email_autorizado(p_email text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from allowed_emails ae join team_members tm on tm.id = ae.member_id
    where ae.email = lower(trim(p_email)) and tm.activo
  );
$$;
grant execute on function public.email_autorizado(text) to anon, authenticated;

-- updated_at automático + registro de cambios de etapa
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger interests_touch before update on interests
  for each row execute function public.touch_updated_at();
create trigger gestiones_touch before update on gestiones
  for each row execute function public.touch_updated_at();

create or replace function public.log_stage_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.etapa is distinct from old.etapa) or (new.estatus is distinct from old.estatus) then
    insert into stage_history (interest_id, etapa_anterior, etapa_nueva, estatus_anterior, estatus_nuevo, motivo, changed_by)
    values (new.id, old.etapa, new.etapa, old.estatus, new.estatus,
            nullif(current_setting('crm.motivo', true), ''), public.current_member_id());
  end if;
  return new;
end $$;

create trigger interests_stage_log after update on interests
  for each row execute function public.log_stage_change();

-- Cambiar etapa/estatus dejando constancia del motivo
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

-- =====================================================================
-- Vista de resumen por interés (lo que usan tablero, lista y "Mi semana")
-- =====================================================================
create or replace view interest_summary with (security_invoker = true) as
with ult as (
  select distinct on (ni.interest_id)
    ni.interest_id, n.id as notice_id, n.numero, n.fecha, n.direccion, n.canal, n.resumen, n.remitente
  from notice_interests ni
  join notices n on n.id = ni.notice_id
  order by ni.interest_id, n.fecha desc nulls last, n.created_at desc
),
cnt as (
  select ni.interest_id,
         count(*) as total_notices,
         count(*) filter (where n.direccion = 'saliente') as notices_salientes,
         max(n.fecha) filter (where n.direccion = 'saliente') as ultima_salida,
         max(n.fecha) filter (where n.direccion = 'entrante') as ultima_entrada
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
  (current_date - coalesce(ult.fecha, i.fecha_inicio)) as dias_sin_novedad,
  coalesce(ges.gestiones_abiertas, 0) as gestiones_abiertas,
  ges.gestion_mas_antigua,
  coalesce(tar.tareas_pendientes, 0) as tareas_pendientes,
  coalesce(tar.tareas_vencidas, 0) as tareas_vencidas
from interests i
left join actors a on a.id = i.rme_id
left join team_members tm on tm.id = i.responsable_id
left join ult on ult.interest_id = i.id
left join cnt on cnt.interest_id = i.id
left join ges on ges.interest_id = i.id
left join tar on tar.interest_id = i.id;

-- =====================================================================
-- Seguridad a nivel de fila: solo miembros autorizados
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array[
    'actors', 'cc_rules', 'interests', 'notices', 'notice_interests', 'gestiones',
    'tasks', 'stage_history', 'inbox_items', 'drafts', 'eco_examples', 'resources', 'catalog_values'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "%s_select" on %I for select to authenticated using (public.is_member())', t, t);
    execute format('create policy "%s_insert" on %I for insert to authenticated with check (public.can_edit())', t, t);
    execute format('create policy "%s_update" on %I for update to authenticated using (public.can_edit()) with check (public.can_edit())', t, t);
    execute format('create policy "%s_delete" on %I for delete to authenticated using (public.can_edit())', t, t);
  end loop;
end $$;

alter table team_members enable row level security;
alter table allowed_emails enable row level security;
create policy "team_select" on team_members for select to authenticated using (public.is_member());
create policy "team_admin" on team_members for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "emails_select" on allowed_emails for select to authenticated using (public.is_member());
create policy "emails_admin" on allowed_emails for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- El historial solo lo escribe el trigger
drop policy "stage_history_update" on stage_history;
drop policy "stage_history_delete" on stage_history;

-- =====================================================================
-- Almacenamiento de archivos (PDFs, capturas de WhatsApp, fichas)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('adjuntos', 'adjuntos', false, 52428800)
on conflict (id) do nothing;

create policy "adjuntos_select" on storage.objects for select to authenticated
  using (bucket_id = 'adjuntos' and public.is_member());
create policy "adjuntos_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'adjuntos' and public.can_edit());
create policy "adjuntos_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'adjuntos' and public.can_edit());
