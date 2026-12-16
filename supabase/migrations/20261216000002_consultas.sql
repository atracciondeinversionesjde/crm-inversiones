-- Historial de «Pregúntale al CRM»: cada pregunta con su respuesta, compartido con todo el equipo.
create table if not exists consultas (
  id uuid primary key default gen_random_uuid(),
  pregunta text not null,
  pregunta_norm text not null,           -- minúsculas, sin acentos ni signos: para detectar preguntas repetidas
  respuesta text not null,
  intereses jsonb not null default '[]', -- [{ id, nombre, ref }]
  autor_id uuid references team_members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists consultas_fecha on consultas (created_at desc);
create index if not exists consultas_norm on consultas (pregunta_norm);

alter table consultas enable row level security;
create policy "consultas_select" on consultas for select to authenticated using (public.is_member());
create policy "consultas_insert" on consultas for insert to authenticated
  with check (public.is_member() and autor_id = public.current_member_id());
create policy "consultas_delete" on consultas for delete to authenticated
  using (autor_id = public.current_member_id() or public.is_admin());
