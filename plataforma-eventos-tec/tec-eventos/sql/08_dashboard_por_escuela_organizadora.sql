-- =====================================================================
-- 08 · DASHBOARD POR ESCUELA ORGANIZADORA
-- El filtro "Escuela" y la gráfica por escuela usan la escuela o área que
-- ORGANIZA el evento (no la procedencia del asistente). Se agrega además
-- el conteo de procedencias de los asistentes.
-- Ejecutar después del 07. Se puede ejecutar más de una vez.
-- =====================================================================

create or replace function public.dashboard_stats(
  p_from date default null, p_to date default null,
  p_event uuid default null, p_school smallint default null)
returns jsonb language sql stable security definer set search_path = public as $$
  with ev as (
    select e.id, e.name, e.event_date, e.school_id
      from public.events e
     where public.can_manage_event(e.id)
       and (p_from   is null or e.event_date >= p_from)
       and (p_to     is null or e.event_date <= p_to)
       and (p_event  is null or e.id = p_event)
       and (p_school is null or e.school_id = p_school)
  ), rg as (
    select r.id, r.event_id, r.status, r.created_at, ev.school_id as event_school,
           coalesce(nullif(trim(p.organization), ''), 'Sin especificar') as origin
      from public.registrations r
      join ev on ev.id = r.event_id
      join public.people p on p.id = r.person_id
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
                         where ev.event_date <= current_date and rg.status <> 'cancelo'),
    'past_attended',   (select count(*) from rg join ev on ev.id = rg.event_id
                         where ev.event_date <= current_date and rg.status = 'asistio'),
    'by_event', (select coalesce(jsonb_agg(x order by x ->> 'date'), '[]'::jsonb) from (
        select jsonb_build_object('id', ev.id, 'name', ev.name, 'date', ev.event_date,
                 'registered', count(rg.id) filter (where rg.status <> 'cancelo'),
                 'attended',   count(rg.id) filter (where rg.status = 'asistio')) x
          from ev left join rg on rg.event_id = ev.id
         group by ev.id, ev.name, ev.event_date) s),
    -- Registros agrupados por la escuela o área que organiza el evento
    'by_school', (select coalesce(jsonb_agg(jsonb_build_object('school_id', school_id, 'total', total, 'events', events)), '[]'::jsonb)
                    from (select ev.school_id, count(rg.id) filter (where rg.status <> 'cancelo') total, count(distinct ev.id) events
                            from ev left join rg on rg.event_id = ev.id group by ev.school_id) s),
    -- Procedencia de los asistentes (texto libre), las 10 más frecuentes
    'by_origin', (select coalesce(jsonb_agg(jsonb_build_object('origin', origin, 'total', total) order by total desc), '[]'::jsonb)
                    from (select origin, count(*) total from rg where status <> 'cancelo'
                           group by origin order by count(*) desc limit 10) s),
    'by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'total', total) order by d), '[]'::jsonb)
                 from (select (created_at at time zone 'America/Mexico_City')::date d, count(*) total
                         from rg group by 1) s)
  )
$$;
