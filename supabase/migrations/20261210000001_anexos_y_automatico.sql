-- Anexos de cada notice (PDF, Word, Excel, imágenes, el correo original…)
create table if not exists notice_files (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid not null references notices(id) on delete cascade,
  path text not null,            -- ruta en el almacenamiento "adjuntos"
  nombre text not null,
  tipo text,
  tamano integer,
  created_at timestamptz not null default now()
);
create index if not exists notice_files_notice_idx on notice_files (notice_id);

alter table notice_files enable row level security;
create policy "notice_files_select" on notice_files for select to authenticated using (public.is_member());
create policy "notice_files_insert" on notice_files for insert to authenticated with check (public.can_edit());
create policy "notice_files_delete" on notice_files for delete to authenticated using (public.can_edit());

-- Los archivos ya ligados con archivo_path pasan a la nueva tabla
insert into notice_files (notice_id, path, nombre)
select id, archivo_path, regexp_replace(archivo_path, '^.*/', '')
from notices where archivo_path is not null
on conflict do nothing;

-- Resultado del procesamiento automático de correos reenviados
alter table inbox_items add column if not exists automatico boolean not null default false;
alter table inbox_items add column if not exists resultado jsonb;

-- El historial de etapas acepta un autor explícito cuando el cambio lo hace el sistema
create or replace function public.log_stage_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.etapa is distinct from old.etapa) or (new.estatus is distinct from old.estatus) then
    insert into stage_history (interest_id, etapa_anterior, etapa_nueva, estatus_anterior, estatus_nuevo, motivo, changed_by)
    values (new.id, old.etapa, new.etapa, old.estatus, new.estatus,
            nullif(current_setting('crm.motivo', true), ''),
            coalesce(public.current_member_id(), nullif(current_setting('crm.member', true), '')::uuid));
  end if;
  return new;
end $$;

-- Cambio de etapa hecho por el sistema (correo reenviado). Solo la llave de servicio puede llamarla.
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
