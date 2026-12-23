-- Revisión de posibles errores de registro.
-- Las reglas se calculan al vuelo en la aplicación; aquí se guarda lo que el equipo descarta
-- («Está bien») o resuelve, y los hallazgos de la auditoría con IA.
create table if not exists revisiones (
  id uuid primary key default gen_random_uuid(),
  clave text not null unique,               -- tipo|ids: identifica el hallazgo para no repetirlo
  tipo text not null,
  origen text not null default 'regla' check (origen in ('regla', 'ia')),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'descartada', 'resuelta')),
  interest_id uuid references interests(id) on delete cascade,
  notice_id uuid references notices(id) on delete cascade,
  titulo text not null,
  detalle text,
  sugerencia jsonb,
  created_by uuid references team_members(id) on delete set null,
  created_at timestamptz not null default now(),
  cerrada_por uuid references team_members(id) on delete set null,
  cerrada_at timestamptz,
  nota text
);
create index if not exists revisiones_interes_idx on revisiones (interest_id) where estado = 'pendiente';

alter table revisiones enable row level security;
drop policy if exists "revisiones_select" on revisiones;
create policy "revisiones_select" on revisiones for select to authenticated using (public.is_member());
drop policy if exists "revisiones_insert" on revisiones;
create policy "revisiones_insert" on revisiones for insert to authenticated with check (public.can_edit());
drop policy if exists "revisiones_update" on revisiones;
create policy "revisiones_update" on revisiones for update to authenticated using (public.can_edit()) with check (public.can_edit());
grant select, insert, update on revisiones to authenticated;
