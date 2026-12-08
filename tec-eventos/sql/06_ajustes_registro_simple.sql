-- =====================================================================
-- 06 · AJUSTES: registro simplificado e importación flexible
-- Ejecutar DESPUÉS de los scripts 01 a 05 (también en instalaciones nuevas).
-- Se puede ejecutar más de una vez sin problema.
-- =====================================================================

-- 1) El correo deja de ser obligatorio (nombre, apellidos, puesto y procedencia bastan).
--    Si se escribe, sigue siendo único y sirve para reutilizar a la persona en otros eventos.
alter table public.people alter column email drop not null;

-- 2) Catálogos (por si el script 05 no se ejecutó completo)
insert into public.schools (id, code, name, sort_order) values
  (1, 'EN',   'Escuela de Negocios', 1),
  (2, 'EHE',  'Escuela de Humanidades y Educación', 2),
  (3, 'ECSG', 'Escuela de Ciencias Sociales y Gobierno', 3),
  (4, 'EIC',  'Escuela de Ingeniería y Ciencias', 4),
  (5, 'EXT',  'Otra / Externo', 5)
on conflict (id) do update set code = excluded.code, name = excluded.name, sort_order = excluded.sort_order;

insert into public.event_categories (name, color) values
  ('Conferencia', '#0834A4'), ('Académico', '#0039A6'), ('Desayuno institucional', '#4F6BB5'),
  ('Taller', '#1F2937'), ('Ceremonia', '#6B7280'), ('Networking', '#2D4A8A')
on conflict (name) do nothing;

-- 3) Cualquier administrador activo puede crear una categoría nueva al registrar un evento
drop policy if exists categories_insert_staff on public.event_categories;
create policy categories_insert_staff on public.event_categories
  for insert to authenticated with check (public.is_staff());

-- 4) Alta de persona: con correo se reutiliza; sin correo se crea un registro nuevo
create or replace function public._upsert_person(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_email text := nullif(lower(trim(coalesce(p ->> 'email', ''))), '');
begin
  if v_email is null then
    insert into public.people (first_name, last_name, email, phone, institutional_id, school_id,
                               program, organization, position, created_by)
    values (trim(p ->> 'first_name'), trim(p ->> 'last_name'), null,
            nullif(trim(p ->> 'phone'), ''), nullif(trim(p ->> 'institutional_id'), ''),
            nullif(p ->> 'school_id', '')::smallint,
            nullif(trim(p ->> 'program'), ''), nullif(trim(p ->> 'organization'), ''),
            nullif(trim(p ->> 'position'), ''), auth.uid())
    returning id into v_id;
    return v_id;
  end if;

  insert into public.people (first_name, last_name, email, phone, institutional_id, school_id,
                             program, organization, position, created_by)
  values (trim(p ->> 'first_name'), trim(p ->> 'last_name'), v_email,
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
revoke execute on function public._upsert_person(jsonb) from public, anon, authenticated;

-- Busca un registro existente en el evento: por correo si lo hay; si no, por nombre completo
create or replace function public._find_registration(p_event uuid, p jsonb)
returns uuid language sql stable security definer set search_path = public as $$
  select r.id
    from public.registrations r join public.people pe on pe.id = r.person_id
   where r.event_id = p_event
     and case when nullif(trim(coalesce(p ->> 'email', '')), '') is not null
              then pe.email = lower(trim(p ->> 'email'))
              else lower(trim(pe.first_name)) = lower(trim(p ->> 'first_name'))
                   and lower(trim(pe.last_name)) = lower(trim(p ->> 'last_name'))
         end
   limit 1
$$;
revoke execute on function public._find_registration(uuid, jsonb) from public, anon, authenticated;

-- 5) Registro manual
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
  if coalesce(trim(p_person ->> 'first_name'), '') = '' or coalesce(trim(p_person ->> 'last_name'), '') = '' then
    raise exception 'Nombre y apellidos son obligatorios.' using errcode = 'P0001';
  end if;
  v_left := public._remaining_capacity(p_event);
  if v_left is not null and v_left <= 0
     and coalesce(p_registration ->> 'status', 'registrado') <> 'cancelo' then
    raise exception 'El evento alcanzó su capacidad máxima.' using errcode = 'P0001';
  end if;
  if public._find_registration(p_event, p_person) is not null then
    raise exception 'Esta persona ya está registrada en el evento.' using errcode = '23505';
  end if;

  v_person := public._upsert_person(p_person);

  insert into public.registrations (event_id, person_id, guest_type, status, requires_food,
                                    diet_type, diet_other, custom_answers, source)
  values (p_event, v_person,
          coalesce(nullif(p_registration ->> 'guest_type', ''), 'otro')::public.guest_type,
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

-- 6) Importación: correo opcional; duplicados por correo o, si no hay, por nombre completo
create or replace function public.import_registrations(
  p_event uuid, p_rows jsonb, p_on_duplicate text default 'skip')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_event public.events;
  v_row jsonb;
  v_idx integer := 0;
  v_person uuid;
  v_reg uuid;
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
      if nullif(trim(coalesce(v_row ->> 'email', '')), '') is not null
         and (v_row ->> 'email') !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
        raise exception 'Correo electrónico inválido';
      end if;

      v_reg := public._find_registration(p_event, v_row);

      if v_reg is not null and p_on_duplicate <> 'update' then
        v_duplicates := v_duplicates + 1;
        continue;
      end if;
      if v_reg is null and v_left is not null and v_left <= 0 then
        raise exception 'Sin cupo disponible';
      end if;

      if v_reg is not null then
        select person_id into v_person from public.registrations where id = v_reg;
        update public.people set
          phone            = coalesce(nullif(trim(v_row ->> 'phone'), ''), phone),
          institutional_id = coalesce(nullif(trim(v_row ->> 'institutional_id'), ''), institutional_id),
          school_id        = coalesce(nullif(v_row ->> 'school_id', '')::smallint, school_id),
          program          = coalesce(nullif(trim(v_row ->> 'program'), ''), program),
          organization     = coalesce(nullif(trim(v_row ->> 'organization'), ''), organization),
          position         = coalesce(nullif(trim(v_row ->> 'position'), ''), position)
        where id = v_person;
        update public.registrations set
          guest_type     = coalesce(nullif(v_row ->> 'guest_type', '')::public.guest_type, guest_type),
          status         = coalesce(nullif(v_row ->> 'status', '')::public.registration_status, status),
          requires_food  = coalesce((v_row ->> 'requires_food')::boolean, requires_food),
          diet_type      = coalesce(nullif(v_row ->> 'diet_type', '')::public.diet_type, diet_type),
          custom_answers = custom_answers || coalesce(v_row -> 'custom_answers', '{}'::jsonb)
        where id = v_reg;
        v_updated := v_updated + 1;
      else
        v_person := public._upsert_person(v_row);
        insert into public.registrations (event_id, person_id, guest_type, status, requires_food,
                                          diet_type, custom_answers, source)
        values (p_event, v_person,
                coalesce(nullif(v_row ->> 'guest_type', ''), 'otro')::public.guest_type,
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
        'email', coalesce(v_row ->> 'email', (v_row ->> 'first_name') || ' ' || (v_row ->> 'last_name')),
        'reason', sqlerrm);
    end;
  end loop;

  return jsonb_build_object('inserted', v_inserted, 'updated', v_updated,
                            'duplicates', v_duplicates, 'rejected', v_rejected);
end $$;
