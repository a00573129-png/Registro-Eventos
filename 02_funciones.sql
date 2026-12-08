-- =====================================================================
-- 02 · FUNCIONES, TRIGGERS Y PROCEDIMIENTOS (RPC)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Utilidades generales
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_updated_at      before update on public.profiles      for each row execute function public.set_updated_at();
create trigger events_updated_at        before update on public.events        for each row execute function public.set_updated_at();
create trigger people_updated_at        before update on public.people        for each row execute function public.set_updated_at();
create trigger registrations_updated_at before update on public.registrations for each row execute function public.set_updated_at();
create trigger health_updated_at        before update on public.registration_health for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Funciones de permisos (SECURITY DEFINER para evitar recursión de RLS)
-- ---------------------------------------------------------------------
create or replace function public.my_role()
returns public.user_role language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active)
$$;

create or replace function public.is_superadmin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active and role = 'superadmin')
$$;

-- ¿Puede el usuario actual administrar (ver registros, editar) este evento?
create or replace function public.can_manage_event(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_superadmin()
      or (public.is_staff() and (
            exists (select 1 from public.events e where e.id = p_event and e.created_by = auth.uid())
         or exists (select 1 from public.event_admins ea where ea.event_id = p_event and ea.user_id = auth.uid())
         ))
$$;

-- ¿Puede ver alergias y restricciones de este evento?
create or replace function public.can_view_health(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_superadmin()
      or (public.is_staff() and (
            exists (select 1 from public.events e where e.id = p_event and e.created_by = auth.uid())
         or exists (select 1 from public.event_admins ea
                    where ea.event_id = p_event and ea.user_id = auth.uid() and ea.can_view_sensitive)
         ))
$$;

-- ¿Puede ver a esta persona? (registrada en un evento suyo, o creada por él)
create or replace function public.can_view_person(p_person uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_superadmin()
      or (public.is_staff() and (
            exists (select 1 from public.people p where p.id = p_person and p.created_by = auth.uid())
         or exists (select 1 from public.registrations r
                    where r.person_id = p_person and public.can_manage_event(r.event_id))
         ))
$$;

-- ---------------------------------------------------------------------
-- Alta automática de perfil al crearse un usuario en Auth.
-- El perfil nace INACTIVO: solo la Edge Function (o un superadmin) lo activa.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Protección de campos de perfil: solo un superadmin cambia rol/escuela/estado.
-- Impide además dejar la plataforma sin superadministradores activos.
-- ---------------------------------------------------------------------
create or replace function public.protect_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_superadmin() then
    if new.role is distinct from old.role
       or new.active is distinct from old.active
       or new.school_id is distinct from old.school_id
       or new.email is distinct from old.email then
      raise exception 'Solo un superadministrador puede modificar rol, escuela, correo o estado.'
        using errcode = '42501';
    end if;
  end if;

  if old.role = 'superadmin' and old.active
     and (new.role <> 'superadmin' or not new.active)
     and not exists (select 1 from public.profiles
                     where role = 'superadmin' and active and id <> old.id) then
    raise exception 'Debe existir al menos un superadministrador activo.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger profiles_protect before update on public.profiles
  for each row execute function public.protect_profile();

-- El creador de un evento solo lo puede reasignar un superadmin
create or replace function public.protect_event_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_superadmin() then
    new.created_by := old.created_by;
  end if;
  return new;
end $$;

create trigger events_protect_owner before update on public.events
  for each row execute function public.protect_event_owner();

-- ---------------------------------------------------------------------
-- Check-in: al marcar "asistió" se guarda fecha/hora y responsable
-- ---------------------------------------------------------------------
create or replace function public.registration_checkin()
returns trigger language plpgsql as $$
begin
  if new.status = 'asistio' and (tg_op = 'INSERT' or old.status is distinct from 'asistio') then
    new.checked_in_at := coalesce(new.checked_in_at, now());
    new.checked_in_by := coalesce(new.checked_in_by, auth.uid());
  elsif new.status <> 'asistio' then
    new.checked_in_at := null;
    new.checked_in_by := null;
  end if;
  return new;
end $$;

create trigger registrations_checkin before insert or update of status on public.registrations
  for each row execute function public.registration_checkin();

-- La fila de salud siempre hereda el evento de su registro
create or replace function public.health_sync_event()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select event_id into new.event_id from public.registrations where id = new.registration_id;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;

create trigger health_sync before insert or update on public.registration_health
  for each row execute function public.health_sync_event();

-- ---------------------------------------------------------------------
-- Historial de actividad (genérico)
-- ---------------------------------------------------------------------
create or replace function public.log_activity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_row      jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_changes  jsonb;
  v_event    uuid;
  v_summary  text;
  v_entity_id text := coalesce(v_row ->> 'id', v_row ->> 'registration_id',
                               (v_row ->> 'event_id') || ':' || (v_row ->> 'user_id'));
begin
  v_event := case tg_table_name
               when 'events' then (v_row ->> 'id')::uuid
               when 'registrations' then (v_row ->> 'event_id')::uuid
               when 'registration_health' then (v_row ->> 'event_id')::uuid
               when 'event_admins' then (v_row ->> 'event_id')::uuid
               else null end;

  if tg_table_name = 'registration_health' then
    -- Nunca se copian datos de salud al historial
    v_changes := null;
    v_summary := 'Información de alergias/restricciones ' ||
                 case tg_op when 'INSERT' then 'capturada' when 'UPDATE' then 'actualizada' else 'eliminada' end;
  elsif tg_op = 'UPDATE' then
    select jsonb_object_agg(o.key, jsonb_build_object('antes', o.value, 'despues', n.value))
      into v_changes
      from jsonb_each(to_jsonb(old)) o
      join jsonb_each(to_jsonb(new)) n using (key)
     where o.value is distinct from n.value
       and o.key not in ('updated_at', 'checked_in_by');
    if v_changes is null then return null; end if;
  else
    v_changes := null;
  end if;

  if v_summary is null then
    v_summary := case tg_table_name
      when 'events'        then coalesce(v_row ->> 'name', '')
      when 'people'        then coalesce(v_row ->> 'first_name', '') || ' ' || coalesce(v_row ->> 'last_name', '')
      when 'profiles'      then coalesce(v_row ->> 'email', '')
      when 'registrations' then 'Registro ' || coalesce(v_row ->> 'status', '')
      when 'event_admins'  then 'Asignación de administrador'
      else tg_table_name end;
  end if;

  insert into public.activity_log (actor_id, actor_email, action, entity, entity_id, event_id, summary, changes)
  values (auth.uid(),
          (select email from public.profiles where id = auth.uid()),
          lower(tg_op), tg_table_name, v_entity_id, v_event, v_summary, v_changes);
  return null;
end $$;

create trigger log_events        after insert or update or delete on public.events              for each row execute function public.log_activity();
create trigger log_people        after insert or update or delete on public.people              for each row execute function public.log_activity();
create trigger log_registrations after insert or update or delete on public.registrations       for each row execute function public.log_activity();
create trigger log_health        after insert or update or delete on public.registration_health for each row execute function public.log_activity();
create trigger log_profiles      after insert or update or delete on public.profiles            for each row execute function public.log_activity();
create trigger log_event_admins  after insert or update or delete on public.event_admins        for each row execute function public.log_activity();

-- =====================================================================
-- PROCEDIMIENTOS (RPC) usados por la aplicación
-- =====================================================================

-- Inserta o actualiza una persona por correo y devuelve su id.
-- Los campos opcionales vacíos no sobrescriben datos existentes.
create or replace function public._upsert_person(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into public.people (first_name, last_name, email, phone, institutional_id, school_id,
                             program, organization, position, created_by)
  values (trim(p ->> 'first_name'), trim(p ->> 'last_name'), lower(trim(p ->> 'email')),
          nullif(trim(p ->> 'phone'), ''), nullif(trim(p ->> 'institutional_id'), ''),
          nullif(p ->> 'school_id', '')::smallint,
          nullif(trim(p ->> 'program'), ''), nullif(trim(p ->> 'organization'), ''),
          nullif(trim(p ->> 'position'), ''), auth.uid())
  on conflict (email) do update set
    first_name       = excluded.first_name,
    last_name        = excluded.last_name,
    phone            = coalesce(excluded.phone, people.phone),
    institutional_id = coalesce(excluded.institutional_id, people.institutional_id),
    school_id        = coalesce(excluded.school_id, people.school_id),
    program          = coalesce(excluded.program, people.program),
    organization     = coalesce(excluded.organization, people.organization),
    position         = coalesce(excluded.position, people.position)
  returning id into v_id;
  return v_id;
end $$;

-- Cupo disponible (null = sin límite)
create or replace function public._remaining_capacity(p_event uuid)
returns integer language sql stable security definer set search_path = public as $$
  select case when e.has_capacity_limit then
           e.capacity - (select count(*) from public.registrations r
                          where r.event_id = e.id and r.status <> 'cancelo')::int
         end
    from public.events e where e.id = p_event
$$;

-- Registro manual de un asistente
create or replace function public.register_attendee(
  p_event uuid, p_person jsonb, p_registration jsonb, p_health jsonb default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_event public.events;
  v_person uuid;
  v_reg uuid;
  v_left integer;
begin
  if not public.can_manage_event(p_event) then
    raise exception 'No tienes permiso para registrar asistentes en este evento.' using errcode = '42501';
  end if;
  select * into v_event from public.events where id = p_event;
  if not v_event.allow_manual then
    raise exception 'Este evento no permite registros manuales.' using errcode = 'P0001';
  end if;
  v_left := public._remaining_capacity(p_event);
  if v_left is not null and v_left <= 0
     and coalesce(p_registration ->> 'status', 'registrado') <> 'cancelo' then
    raise exception 'El evento alcanzó su capacidad máxima.' using errcode = 'P0001';
  end if;

  v_person := public._upsert_person(p_person);

  if exists (select 1 from public.registrations where event_id = p_event and person_id = v_person) then
    raise exception 'Esta persona ya está registrada en el evento.' using errcode = '23505';
  end if;

  insert into public.registrations (event_id, person_id, guest_type, status, requires_food,
                                    diet_type, diet_other, custom_answers, source)
  values (p_event, v_person,
          coalesce(nullif(p_registration ->> 'guest_type', ''), 'estudiante')::public.guest_type,
          coalesce(nullif(p_registration ->> 'status', ''),
                   case when v_event.requires_confirmation then 'pendiente' else 'registrado' end)::public.registration_status,
          coalesce((p_registration ->> 'requires_food')::boolean, false),
          nullif(p_registration ->> 'diet_type', '')::public.diet_type,
          nullif(trim(p_registration ->> 'diet_other'), ''),
          coalesce(p_registration -> 'custom_answers', '{}'::jsonb),
          'manual')
  returning id into v_reg;

  if p_health is not null and public.can_view_health(p_event) then
    insert into public.registration_health (registration_id, event_id, has_allergies, allergies,
                                            has_restrictions, restrictions, notes)
    values (v_reg, p_event,
            coalesce((p_health ->> 'has_allergies')::boolean, false),
            coalesce(array(select jsonb_array_elements_text(p_health -> 'allergies')), '{}'),
            coalesce((p_health ->> 'has_restrictions')::boolean, false),
            nullif(trim(p_health ->> 'restrictions'), ''),
            nullif(trim(p_health ->> 'notes'), ''));
  end if;
  return v_reg;
end $$;

-- Importación masiva. p_rows: arreglo de objetos con los campos de persona,
-- registro y salud. p_on_duplicate: 'skip' (omitir) o 'update' (actualizar).
create or replace function public.import_registrations(
  p_event uuid, p_rows jsonb, p_on_duplicate text default 'skip')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_event public.events;
  v_row jsonb;
  v_idx integer := 0;
  v_person uuid;
  v_reg uuid;
  v_exists boolean;
  v_left integer;
  v_health boolean := public.can_view_health(p_event);
  v_inserted integer := 0;
  v_updated integer := 0;
  v_duplicates integer := 0;
  v_rejected jsonb := '[]'::jsonb;
begin
  if not public.can_manage_event(p_event) then
    raise exception 'No tienes permiso para importar en este evento.' using errcode = '42501';
  end if;
  select * into v_event from public.events where id = p_event;
  if not v_event.allow_import then
    raise exception 'Este evento no permite importar registros.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'Se esperaban como máximo 2000 filas por envío.' using errcode = '22023';
  end if;

  v_left := public._remaining_capacity(p_event);

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_idx := v_idx + 1;
    begin
      if coalesce(trim(v_row ->> 'first_name'), '') = '' or coalesce(trim(v_row ->> 'last_name'), '') = '' then
        raise exception 'Nombre y apellidos son obligatorios';
      end if;
      if coalesce(v_row ->> 'email', '') !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
        raise exception 'Correo electrónico inválido';
      end if;

      select r.id into v_reg
        from public.registrations r join public.people p on p.id = r.person_id
       where r.event_id = p_event and p.email = lower(trim(v_row ->> 'email'));
      v_exists := found;

      if v_exists and p_on_duplicate <> 'update' then
        v_duplicates := v_duplicates + 1;
        continue;
      end if;
      if not v_exists and v_left is not null and v_left <= 0 then
        raise exception 'Sin cupo disponible';
      end if;

      v_person := public._upsert_person(v_row);

      if v_exists then
        update public.registrations set
          guest_type    = coalesce(nullif(v_row ->> 'guest_type', '')::public.guest_type, guest_type),
          status        = coalesce(nullif(v_row ->> 'status', '')::public.registration_status, status),
          requires_food = coalesce((v_row ->> 'requires_food')::boolean, requires_food),
          diet_type     = coalesce(nullif(v_row ->> 'diet_type', '')::public.diet_type, diet_type),
          custom_answers = custom_answers || coalesce(v_row -> 'custom_answers', '{}'::jsonb)
        where id = v_reg;
        v_updated := v_updated + 1;
      else
        insert into public.registrations (event_id, person_id, guest_type, status, requires_food,
                                          diet_type, custom_answers, source)
        values (p_event, v_person,
                coalesce(nullif(v_row ->> 'guest_type', ''), 'estudiante')::public.guest_type,
                coalesce(nullif(v_row ->> 'status', ''),
                         case when v_event.requires_confirmation then 'pendiente' else 'registrado' end)::public.registration_status,
                coalesce((v_row ->> 'requires_food')::boolean, false),
                nullif(v_row ->> 'diet_type', '')::public.diet_type,
                coalesce(v_row -> 'custom_answers', '{}'::jsonb),
                'importacion')
        returning id into v_reg;
        v_inserted := v_inserted + 1;
        if v_left is not null then v_left := v_left - 1; end if;
      end if;

      if v_health and (v_row ? 'has_allergies' or v_row ? 'allergies' or v_row ? 'restrictions') then
        insert into public.registration_health (registration_id, event_id, has_allergies, allergies,
                                                has_restrictions, restrictions)
        values (v_reg, p_event,
                coalesce((v_row ->> 'has_allergies')::boolean,
                         jsonb_array_length(coalesce(v_row -> 'allergies', '[]'::jsonb)) > 0),
                coalesce(array(select jsonb_array_elements_text(coalesce(v_row -> 'allergies', '[]'::jsonb))), '{}'),
                coalesce((v_row ->> 'has_restrictions')::boolean, nullif(trim(v_row ->> 'restrictions'), '') is not null),
                nullif(trim(v_row ->> 'restrictions'), ''))
        on conflict (registration_id) do update set
          has_allergies = excluded.has_allergies, allergies = excluded.allergies,
          has_restrictions = excluded.has_restrictions, restrictions = excluded.restrictions;
      end if;
    exception when others then
      v_rejected := v_rejected || jsonb_build_object(
        'row', coalesce((v_row ->> '_row')::int, v_idx),
        'email', v_row ->> 'email',
        'reason', sqlerrm);
    end;
  end loop;

  return jsonb_build_object('inserted', v_inserted, 'updated', v_updated,
                            'duplicates', v_duplicates, 'rejected', v_rejected);
end $$;

-- Check-in por código QR / token
create or replace function public.check_in_by_token(p_token uuid, p_event uuid default null)
returns table (registration_id uuid, full_name text, event_id uuid, event_name text, previous_status public.registration_status)
language plpgsql security definer set search_path = public as $$
declare v_reg public.registrations;
begin
  select * into v_reg from public.registrations where qr_token = p_token;
  if not found then
    raise exception 'Código no reconocido.' using errcode = 'P0002';
  end if;
  if not public.can_manage_event(v_reg.event_id) then
    raise exception 'No tienes permiso sobre este evento.' using errcode = '42501';
  end if;
  if p_event is not null and v_reg.event_id <> p_event then
    raise exception 'El código pertenece a otro evento: %', (select name from public.events where id = v_reg.event_id)
      using errcode = 'P0001';
  end if;
  if v_reg.status = 'cancelo' then
    raise exception 'El registro de esta persona está cancelado.' using errcode = 'P0001';
  end if;
  update public.registrations set status = 'asistio' where id = v_reg.id;
  return query
    select v_reg.id, p.first_name || ' ' || p.last_name, e.id, e.name, v_reg.status
      from public.people p, public.events e
     where p.id = v_reg.person_id and e.id = v_reg.event_id;
end $$;

-- Conteos agregados por evento (sin datos personales), visibles para todo el personal.
-- Se usan en calendario y listados.
create or replace function public.event_counts()
returns table (event_id uuid, registered integer, confirmed integer, attended integer)
language sql stable security definer set search_path = public as $$
  select r.event_id,
         count(*) filter (where r.status <> 'cancelo')::int,
         count(*) filter (where r.status in ('confirmado', 'asistio'))::int,
         count(*) filter (where r.status = 'asistio')::int
    from public.registrations r
   where public.is_staff()
   group by r.event_id
$$;

-- Indicadores del dashboard (solo eventos que el usuario administra)
create or replace function public.dashboard_stats(
  p_from date default null, p_to date default null,
  p_event uuid default null, p_school smallint default null)
returns jsonb language sql stable security definer set search_path = public as $$
  with ev as (
    select e.id, e.name, e.event_date
      from public.events e
     where public.can_manage_event(e.id)
       and (p_from  is null or e.event_date >= p_from)
       and (p_to    is null or e.event_date <= p_to)
       and (p_event is null or e.id = p_event)
  ), rg as (
    select r.id, r.event_id, r.status, r.created_at, p.school_id
      from public.registrations r
      join ev on ev.id = r.event_id
      join public.people p on p.id = r.person_id
     where p_school is null or p.school_id = p_school
  )
  select jsonb_build_object(
    'events_total',    (select count(*) from ev),
    'events_upcoming', (select count(*) from ev where event_date >= current_date),
    'events_past',     (select count(*) from ev where event_date <  current_date),
    'registered',      (select count(*) from rg where status <> 'cancelo'),
    'confirmed',       (select count(*) from rg where status in ('confirmado', 'asistio')),
    'attended',        (select count(*) from rg where status = 'asistio'),
    'no_show',         (select count(*) from rg where status = 'no_asistio'),
    'pending',         (select count(*) from rg where status in ('registrado', 'pendiente')),
    'past_registered', (select count(*) from rg join ev on ev.id = rg.event_id
                         where ev.event_date < current_date and rg.status <> 'cancelo'),
    'past_attended',   (select count(*) from rg join ev on ev.id = rg.event_id
                         where ev.event_date < current_date and rg.status = 'asistio'),
    'by_event', (select coalesce(jsonb_agg(x order by x ->> 'date'), '[]'::jsonb) from (
        select jsonb_build_object('id', ev.id, 'name', ev.name, 'date', ev.event_date,
                 'registered', count(rg.id) filter (where rg.status <> 'cancelo'),
                 'attended',   count(rg.id) filter (where rg.status = 'asistio')) x
          from ev left join rg on rg.event_id = ev.id
         group by ev.id, ev.name, ev.event_date) s),
    'by_school', (select coalesce(jsonb_agg(jsonb_build_object('school_id', school_id, 'total', total)), '[]'::jsonb)
                    from (select school_id, count(*) total from rg where status <> 'cancelo' group by school_id) s),
    'by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'total', total) order by d), '[]'::jsonb)
                 from (select (created_at at time zone 'America/Mexico_City')::date d, count(*) total
                         from rg group by 1) s)
  )
$$;

-- Permisos de ejecución: solo usuarios autenticados
-- (Se revoca solo sobre las funciones propias, no sobre las de extensiones como citext.)
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
  end loop;
end $$;
revoke execute on function public._upsert_person(jsonb) from authenticated;
revoke execute on function public._remaining_capacity(uuid) from authenticated;
grant execute on function public.register_attendee(uuid, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.import_registrations(uuid, jsonb, text) to authenticated;
grant execute on function public.check_in_by_token(uuid, uuid) to authenticated;
grant execute on function public.event_counts() to authenticated;
grant execute on function public.dashboard_stats(date, date, uuid, smallint) to authenticated;
grant execute on function public.my_role(), public.is_staff(), public.is_superadmin(),
                          public.can_manage_event(uuid), public.can_view_health(uuid),
                          public.can_view_person(uuid) to authenticated;
