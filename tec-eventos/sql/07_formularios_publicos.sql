-- =====================================================================
-- 07 · ADMISIONES, TIPOS DE REGISTRO Y FORMULARIO PÚBLICO DE INSCRIPCIÓN
-- Ejecutar DESPUÉS del script 06. Se puede ejecutar más de una vez.
-- =====================================================================

-- 1) Admisiones como área organizadora (no se usa para clasificar asistentes)
alter table public.schools add column if not exists for_attendees boolean not null default true;
insert into public.schools (id, code, name, sort_order, for_attendees)
values (6, 'ADM', 'Admisiones', 6, false)
on conflict (id) do update set code = excluded.code, name = excluded.name, for_attendees = false;

-- 2) Tipo de registro y formulario público por evento
alter table public.events add column if not exists registration_template text not null default 'personalizado';
alter table public.events add column if not exists public_form_enabled boolean not null default false;
alter table public.events add column if not exists public_form_token uuid not null default gen_random_uuid();
do $$ begin
  alter table public.events add constraint events_public_form_token_key unique (public_form_token);
exception when duplicate_table or duplicate_object then null; end $$;
do $$ begin
  alter table public.events add constraint events_registration_template_check check (registration_template in
    ('personalizado', 'externos_basico', 'comunidad_tec', 'externos_alimentos', 'visitantes', 'visitantes_alimentos'));
exception when duplicate_object then null; end $$;

-- 3) Origen "formulario" para los registros que llegan por el enlace público
alter type public.registration_source add value if not exists 'formulario';

-- 4) Información pública del evento (solo lo necesario para mostrar el formulario)
create or replace function public.public_event_form(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', e.name,
    'description', e.description,
    'event_date', e.event_date,
    'start_time', e.start_time,
    'end_time', e.end_time,
    'venue', e.venue,
    'address', e.address,
    'modality', e.modality,
    'attendee_instructions', e.attendee_instructions,
    'contact_info', e.contact_info,
    'template', e.registration_template,
    'form_config', e.form_config,
    'food_enabled', e.food_enabled,
    'image_path', e.image_path,
    'organizer', coalesce((select s.name from public.schools s where s.id = e.school_id), ''),
    'is_open', e.public_form_enabled and e.registration_open
               and (e.registration_deadline is null or current_date <= e.registration_deadline)
               and e.event_date >= current_date,
    'is_full', coalesce(public._remaining_capacity(e.id) <= 0, false)
  )
  from public.events e
  where e.public_form_token = p_token and e.public_form_enabled
$$;

-- 5) Inscripción pública: valida el evento, evita duplicados y respeta el cupo
create or replace function public.public_register(p_token uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_event public.events;
  v_left integer;
  v_person uuid;
  v_reg uuid;
  v_qr uuid;
  v_clean jsonb;
  v_guest public.guest_type;
  v_req text;
  v_t text := '';
begin
  select * into v_event from public.events where public_form_token = p_token;
  if not found or not v_event.public_form_enabled then
    raise exception 'Este formulario no está disponible.' using errcode = 'P0001';
  end if;
  if not v_event.registration_open
     or (v_event.registration_deadline is not null and current_date > v_event.registration_deadline)
     or v_event.event_date < current_date then
    raise exception 'El registro para este evento ya está cerrado.' using errcode = 'P0001';
  end if;
  -- Campo trampa contra registros automáticos
  if coalesce(p ->> 'website', '') <> '' then
    raise exception 'No fue posible completar el registro.' using errcode = 'P0001';
  end if;
  if coalesce((p ->> 'consent')::boolean, false) is not true then
    raise exception 'Debes aceptar el uso de tus datos para continuar.' using errcode = 'P0001';
  end if;

  -- Limpieza y límites de longitud
  v_clean := jsonb_build_object(
    'first_name', left(trim(coalesce(p ->> 'first_name', '')), 80),
    'last_name', left(trim(coalesce(p ->> 'last_name', '')), 120),
    'email', nullif(left(lower(trim(coalesce(p ->> 'email', ''))), 160), ''),
    'phone', nullif(left(trim(coalesce(p ->> 'phone', '')), 40), ''),
    'institutional_id', nullif(upper(left(trim(coalesce(p ->> 'institutional_id', '')), 20)), ''),
    'organization', nullif(left(trim(coalesce(p ->> 'organization', '')), 160), ''),
    'position', nullif(left(trim(coalesce(p ->> 'position', '')), 120), '')
  );

  if v_clean ->> 'first_name' = '' or v_clean ->> 'last_name' = '' then
    raise exception 'Escribe tu nombre y apellidos.' using errcode = 'P0001';
  end if;
  if v_clean ->> 'email' is not null and (v_clean ->> 'email') !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'El correo electrónico no es válido.' using errcode = 'P0001';
  end if;
  -- Campos obligatorios definidos por el tipo de registro
  for v_req in select jsonb_array_elements_text(coalesce(v_event.form_config -> 'public_required', '[]'::jsonb)) loop
    if coalesce(v_clean ->> v_req, '') = '' then
      raise exception 'Falta completar un campo obligatorio.' using errcode = 'P0001';
    end if;
  end loop;

  if public._find_registration(v_event.id, v_clean) is not null then
    raise exception 'Ya estás registrado en este evento.' using errcode = 'P0001';
  end if;
  v_left := public._remaining_capacity(v_event.id);
  if v_left is not null and v_left <= 0 then
    raise exception 'El evento alcanzó su cupo máximo.' using errcode = 'P0001';
  end if;

  -- Clasificación: externos -> Otra / Externo; comunidad Tec según matrícula (A = alumno, L = colaborador/profesor)
  if v_event.registration_template = 'comunidad_tec' then
    v_t := upper(left(coalesce(v_clean ->> 'institutional_id', ''), 1));
    v_guest := case v_t when 'A' then 'estudiante' when 'L' then 'profesor' else 'otro' end;
  elsif v_event.registration_template in ('externos_basico', 'externos_alimentos') then
    v_guest := 'estudiante';
    v_clean := v_clean || jsonb_build_object('school_id', 5);
  elsif v_event.registration_template in ('visitantes', 'visitantes_alimentos') then
    v_guest := 'externo';
    v_clean := v_clean || jsonb_build_object('school_id', 5);
  else
    v_guest := 'otro';
  end if;

  v_person := public._upsert_person(v_clean);

  insert into public.registrations (event_id, person_id, guest_type, status, requires_food, diet_type,
                                    diet_other, source, created_by)
  values (v_event.id, v_person, v_guest,
          case when v_event.requires_confirmation then 'pendiente' else 'registrado' end::public.registration_status,
          v_event.food_enabled and coalesce((p ->> 'requires_food')::boolean, false),
          case when v_event.food_enabled then nullif(p ->> 'diet_type', '')::public.diet_type end,
          case when v_event.food_enabled then nullif(left(trim(coalesce(p ->> 'diet_other', '')), 120), '') end,
          'formulario', null)
  returning id, qr_token into v_reg, v_qr;

  if v_event.food_enabled and (coalesce((p ->> 'has_allergies')::boolean, false) or coalesce((p ->> 'has_restrictions')::boolean, false)) then
    insert into public.registration_health (registration_id, event_id, has_allergies, allergies,
                                            has_restrictions, restrictions, notes, updated_by)
    values (v_reg, v_event.id,
            coalesce((p ->> 'has_allergies')::boolean, false),
            coalesce(array(select left(x, 60) from jsonb_array_elements_text(coalesce(p -> 'allergies', '[]'::jsonb)) x limit 15), '{}'),
            coalesce((p ->> 'has_restrictions')::boolean, false),
            nullif(left(trim(coalesce(p ->> 'restrictions', '')), 300), ''),
            nullif(left(trim(coalesce(p ->> 'food_notes', '')), 300), ''),
            null);
  end if;

  return jsonb_build_object('qr_token', v_qr, 'event_name', v_event.name, 'event_date', v_event.event_date,
                            'start_time', v_event.start_time, 'status',
                            case when v_event.requires_confirmation then 'pendiente' else 'registrado' end);
end $$;

-- Solo estas dos funciones quedan disponibles sin iniciar sesión
revoke execute on function public.public_event_form(uuid) from public;
revoke execute on function public.public_register(uuid, jsonb) from public;
grant execute on function public.public_event_form(uuid) to anon, authenticated;
grant execute on function public.public_register(uuid, jsonb) to anon, authenticated;
