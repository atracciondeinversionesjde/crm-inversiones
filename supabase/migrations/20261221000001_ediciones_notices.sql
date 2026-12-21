-- =====================================================================
-- Historial de ediciones de las comunicaciones (notices) de la línea de tiempo.
-- Cada cambio queda registrado por un trigger: quién, cuándo, por qué y el valor
-- anterior y nuevo de cada campo. Nadie puede modificar ni borrar el historial.
-- =====================================================================

create table if not exists notice_ediciones (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid not null references notices(id) on delete cascade,
  editado_por uuid references team_members(id) on delete set null,  -- null = proceso automático
  editado_at timestamptz not null default now(),
  motivo text,
  cambios jsonb not null   -- {"campo": {"antes": …, "despues": …}, …}
);
create index if not exists notice_ediciones_notice_idx on notice_ediciones (notice_id, editado_at desc);

alter table notice_ediciones enable row level security;
drop policy if exists "notice_ediciones_select" on notice_ediciones;
create policy "notice_ediciones_select" on notice_ediciones for select to authenticated using (public.is_member());
-- Sin políticas de insert/update/delete: solo el trigger escribe.

create or replace function public.registrar_edicion_notice() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  campos text[] := array['numero', 'fecha', 'canal', 'direccion', 'remitente', 'destinatarios', 'cc', 'asunto', 'resumen', 'refs', 'drive_url'];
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

drop trigger if exists notices_historial on notices;
create trigger notices_historial after update on notices
  for each row execute function public.registrar_edicion_notice();

-- Edita un notice con un motivo. Corre con los permisos de quien llama (RLS: solo editores).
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
    drive_url     = case when p_datos ? 'drive_url' then p_datos ->> 'drive_url' else drive_url end
  where id = p_id;
  if not found then
    raise exception 'No se encontró el registro o no tienes permiso para editarlo.';
  end if;
  perform set_config('crm.motivo', '', true);
end $$;

grant execute on function public.editar_notice(uuid, jsonb, text) to authenticated;
