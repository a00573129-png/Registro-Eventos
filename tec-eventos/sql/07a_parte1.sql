-- =====================================================================
-- 07 · PARTE 1 de 2 — Admisiones, tipos de registro y formulario público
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
