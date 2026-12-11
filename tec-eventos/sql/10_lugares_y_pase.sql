-- =====================================================================
-- 10 · LUGARES, CONTROL DE HORARIOS Y PASE DIGITAL DEL ASISTENTE
-- Ejecutar después del 09. Se puede ejecutar más de una vez.
-- =====================================================================

-- 1) Catálogo de lugares (se pueden agregar nuevos desde la plataforma)
create table if not exists public.venues (
  id          serial primary key,
  name        text not null check (length(trim(name)) > 0),
  active      boolean not null default true,
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create unique index if not exists venues_name_unique on public.venues (lower(trim(name)));

insert into public.venues (name) values
  ('Sala de Juicios Orales'), ('Auditorio Principal'), ('Sala Medici I'), ('Sala Medici II'),
  ('Sala Blanca'), ('Coworking Parque 100'), ('Sala de Toma de Decisiones')
on conflict do nothing;

alter table public.venues enable row level security;
drop policy if exists venues_select on public.venues;
drop policy if exists venues_insert on public.venues;
drop policy if exists venues_admin on public.venues;
create policy venues_select on public.venues for select to authenticated using (public.is_staff());
create policy venues_insert on public.venues for insert to authenticated with check (public.is_staff());
create policy venues_admin on public.venues for all to authenticated
  using (public.is_superadmin()) with check (public.is_superadmin());
grant select, insert, update, delete on public.venues to authenticated;
grant usage, select on sequence public.venues_id_seq to authenticated;

-- 2) Un lugar no puede apartarse dos veces a la misma hora.
--    Si el evento no tiene hora de fin se considera una duración de 1 hora.
--    Los eventos virtuales no ocupan lugar.
create or replace function public.check_venue_conflict()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_conf record;
  v_end time;
begin
  if new.venue is null or trim(new.venue) = '' or new.modality = 'virtual' then
    return new;
  end if;
  -- Al editar, solo se revisa si cambió el lugar, la fecha, el horario o la modalidad
  if tg_op = 'UPDATE'
     and new.venue is not distinct from old.venue and new.event_date = old.event_date
     and new.start_time = old.start_time and new.end_time is not distinct from old.end_time
     and new.modality = old.modality then
    return new;
  end if;

  v_end := coalesce(new.end_time, least(new.start_time + interval '1 hour', time '23:59'));

  select e.name, e.start_time, coalesce(e.end_time, least(e.start_time + interval '1 hour', time '23:59')) as end_t
    into v_conf
    from public.events e
   where e.id <> new.id
     and e.event_date = new.event_date
     and e.modality <> 'virtual'
     and lower(trim(e.venue)) = lower(trim(new.venue))
     and e.start_time < v_end
     and new.start_time < coalesce(e.end_time, least(e.start_time + interval '1 hour', time '23:59'))
   order by e.start_time
   limit 1;

  if found then
    raise exception 'El lugar "%" ya está apartado el % de % a % por el evento "%". Elige otro horario o lugar.',
      trim(new.venue), to_char(new.event_date, 'DD/MM/YYYY'),
      to_char(v_conf.start_time, 'HH24:MI'), to_char(v_conf.end_t, 'HH24:MI'), v_conf.name
      using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists events_venue_conflict on public.events;
create trigger events_venue_conflict before insert or update on public.events
  for each row execute function public.check_venue_conflict();

-- 3) Pase digital: lo que ve la persona al escanear su código QR
create or replace function public.public_pass(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'first_name', p.first_name, 'last_name', p.last_name,
    'status', r.status, 'checked_in_at', r.checked_in_at,
    'event_name', e.name, 'event_date', e.event_date,
    'start_time', e.start_time, 'end_time', e.end_time,
    'venue', e.venue, 'address', e.address, 'modality', e.modality, 'virtual_url', e.virtual_url,
    'instructions', e.attendee_instructions, 'contact_info', e.contact_info,
    'organizer', (select s.name from public.schools s where s.id = e.school_id))
  from public.registrations r
  join public.people p on p.id = r.person_id
  join public.events e on e.id = r.event_id
  where r.qr_token = p_token
$$;
revoke execute on function public.public_pass(uuid) from public;
grant execute on function public.public_pass(uuid) to anon, authenticated;
revoke execute on function public.check_venue_conflict() from public, anon;
