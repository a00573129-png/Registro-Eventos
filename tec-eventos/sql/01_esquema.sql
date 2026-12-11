-- =====================================================================
-- Plataforma de Gestión de Eventos · Tecnológico de Monterrey
-- 01 · ESQUEMA DE BASE DE DATOS
-- Ejecutar en Supabase > SQL Editor, en este orden: 01, 02, 03, 04, 05.
-- =====================================================================

create extension if not exists pgcrypto;
create extension if not exists citext;

-- ---------------------------------------------------------------------
-- Tipos enumerados
-- ---------------------------------------------------------------------
create type public.user_role as enum ('superadmin', 'admin', 'director');

create type public.event_modality as enum ('presencial', 'virtual', 'hibrida');

create type public.guest_type as enum (
  'estudiante', 'profesor', 'colaborador', 'directivo', 'externo', 'ponente', 'otro'
);

create type public.registration_status as enum (
  'registrado', 'confirmado', 'asistio', 'no_asistio', 'cancelo', 'pendiente'
);

create type public.diet_type as enum (
  'omnivora', 'vegetariana', 'vegana', 'pescetariana', 'otra'
);

create type public.registration_source as enum ('manual', 'importacion', 'qr');

-- ---------------------------------------------------------------------
-- Catálogos
-- ---------------------------------------------------------------------
create table public.schools (
  id          smallint primary key,
  code        text not null unique,
  name        text not null,
  sort_order  smallint not null default 0
);

create table public.event_categories (
  id          serial primary key,
  name        text not null unique,
  color       text not null default '#0039A6' check (color ~* '^#[0-9a-f]{6}$'),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Perfiles de administradores (1:1 con auth.users)
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       citext not null unique,
  full_name   text not null default '',
  role        public.user_role not null default 'director',
  school_id   smallint references public.schools (id),
  active      boolean not null default false,
  invited_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Eventos
-- ---------------------------------------------------------------------
create table public.events (
  id                     uuid primary key default gen_random_uuid(),
  -- Información general
  name                   text not null check (length(trim(name)) > 0),
  description            text,
  image_path             text,
  category_id            integer references public.event_categories (id) on delete set null,
  organizer_name         text,
  school_id              smallint references public.schools (id),
  -- Logística
  event_date             date not null,
  start_time             time not null,
  end_time               time,
  venue                  text,
  address                text,
  modality               public.event_modality not null default 'presencial',
  virtual_url            text,
  has_capacity_limit     boolean not null default false,
  capacity               integer check (capacity is null or capacity > 0),
  -- Información adicional
  special_requirements   text,
  materials              text,
  attendee_instructions  text,
  registration_deadline  date,
  contact_info           text,
  internal_notes         text,
  -- Configuración de registro
  registration_open      boolean not null default true,
  allow_manual           boolean not null default true,
  allow_import           boolean not null default true,
  requires_confirmation  boolean not null default false,
  food_enabled           boolean not null default false,
  -- Campos configurables del formulario de asistentes:
  -- { "standard": { "phone": {"enabled":true,"required":false}, ... },
  --   "custom":   [ {"key":"talla","label":"Talla","type":"select","options":["S","M"],"required":false} ] }
  form_config            jsonb not null default '{}'::jsonb,
  created_by             uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint events_time_order check (end_time is null or end_time > start_time),
  constraint events_capacity_required check (not has_capacity_limit or capacity is not null)
);

create index events_date_idx       on public.events (event_date);
create index events_school_idx     on public.events (school_id);
create index events_created_by_idx on public.events (created_by);

-- Administradores asignados a un evento
create table public.event_admins (
  event_id            uuid not null references public.events (id) on delete cascade,
  user_id             uuid not null references public.profiles (id) on delete cascade,
  can_view_sensitive  boolean not null default true,
  assigned_by         uuid references public.profiles (id) on delete set null default auth.uid(),
  assigned_at         timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index event_admins_user_idx on public.event_admins (user_id);

-- ---------------------------------------------------------------------
-- Personas (se reutilizan entre eventos; el correo es único)
-- ---------------------------------------------------------------------
create table public.people (
  id                uuid primary key default gen_random_uuid(),
  first_name        text not null check (length(trim(first_name)) > 0),
  last_name         text not null check (length(trim(last_name)) > 0),
  email             citext not null unique check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone             text,
  institutional_id  text,
  school_id         smallint references public.schools (id),
  program           text,
  organization      text,
  position          text,
  created_by        uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index people_name_idx on public.people (lower(last_name), lower(first_name));

-- ---------------------------------------------------------------------
-- Registros: relación persona-evento
-- ---------------------------------------------------------------------
create table public.registrations (
  id              uuid primary key default gen_random_uuid(),
  event_id        uuid not null references public.events (id) on delete cascade,
  person_id       uuid not null references public.people (id) on delete restrict,
  guest_type      public.guest_type not null default 'estudiante',
  status          public.registration_status not null default 'registrado',
  -- Alimentación (preferencias; NO incluye alergias)
  requires_food   boolean not null default false,
  diet_type       public.diet_type,
  diet_other      text,
  -- Respuestas a campos personalizados del evento
  custom_answers  jsonb not null default '{}'::jsonb,
  source          public.registration_source not null default 'manual',
  -- Preparado para acceso con código QR
  qr_token        uuid not null default gen_random_uuid() unique,
  checked_in_at   timestamptz,
  checked_in_by   uuid references public.profiles (id) on delete set null,
  created_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (event_id, person_id)
);
create index registrations_event_idx  on public.registrations (event_id);
create index registrations_person_idx on public.registrations (person_id);
create index registrations_status_idx on public.registrations (event_id, status);

-- ---------------------------------------------------------------------
-- Información sensible de salud (alergias y restricciones)
-- Tabla separada para poder restringir su acceso de forma independiente.
-- ---------------------------------------------------------------------
create table public.registration_health (
  registration_id   uuid primary key references public.registrations (id) on delete cascade,
  event_id          uuid not null references public.events (id) on delete cascade,
  has_allergies     boolean not null default false,
  allergies         text[] not null default '{}',
  has_restrictions  boolean not null default false,
  restrictions      text,
  notes             text,
  updated_by        uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at        timestamptz not null default now()
);
create index registration_health_event_idx on public.registration_health (event_id);

-- ---------------------------------------------------------------------
-- Historial de actividad (lo llenan los triggers)
-- ---------------------------------------------------------------------
create table public.activity_log (
  id           bigint generated always as identity primary key,
  occurred_at  timestamptz not null default now(),
  actor_id     uuid,
  actor_email  text,
  action       text not null,
  entity       text not null,
  entity_id    text,
  event_id     uuid,
  summary      text,
  changes      jsonb
);
create index activity_log_entity_idx on public.activity_log (entity, entity_id);
create index activity_log_event_idx  on public.activity_log (event_id);
create index activity_log_time_idx   on public.activity_log (occurred_at desc);
