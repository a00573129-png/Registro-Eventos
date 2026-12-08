-- =====================================================================
-- 03 · SEGURIDAD A NIVEL DE FILA (RLS)
-- Todas las tablas quedan cerradas por defecto. Solo usuarios autenticados
-- con perfil ACTIVO pueden leer o escribir, y siempre dentro de sus permisos.
-- =====================================================================

alter table public.schools             enable row level security;
alter table public.event_categories    enable row level security;
alter table public.profiles            enable row level security;
alter table public.events              enable row level security;
alter table public.event_admins        enable row level security;
alter table public.people              enable row level security;
alter table public.registrations       enable row level security;
alter table public.registration_health enable row level security;
alter table public.activity_log        enable row level security;

-- El rol anónimo no tiene acceso a ninguna tabla
revoke all on all tables in schema public from anon;

-- ---------- Escuelas ----------
create policy schools_select on public.schools
  for select to authenticated using (true);
create policy schools_write on public.schools
  for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());

-- ---------- Categorías ----------
create policy categories_select on public.event_categories
  for select to authenticated using (public.is_staff());
create policy categories_write on public.event_categories
  for all to authenticated using (public.is_superadmin()) with check (public.is_superadmin());

-- ---------- Perfiles ----------
-- Cada usuario ve su propio perfil (aunque esté inactivo, para mostrar el aviso);
-- el personal activo ve el directorio de administradores (nombre, correo, rol).
create policy profiles_select on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_staff());
-- Cada quien edita su nombre; el superadmin edita todo (ver trigger protect_profile)
create policy profiles_update on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.is_superadmin())
  with check (id = auth.uid() or public.is_superadmin());
-- Altas: solo por trigger de Auth o Edge Function (service role). Sin política INSERT/DELETE.

-- ---------- Eventos ----------
-- El calendario institucional es visible para todo el personal activo
create policy events_select on public.events
  for select to authenticated using (public.is_staff());
create policy events_insert on public.events
  for insert to authenticated
  with check (public.is_staff() and created_by = auth.uid());
create policy events_update on public.events
  for update to authenticated
  using (public.can_manage_event(id)) with check (public.can_manage_event(id));
create policy events_delete on public.events
  for delete to authenticated
  using (public.is_superadmin() or (public.is_staff() and created_by = auth.uid()));

-- ---------- Asignaciones de administradores a eventos ----------
create policy event_admins_select on public.event_admins
  for select to authenticated using (public.is_staff());
create policy event_admins_write on public.event_admins
  for all to authenticated
  using (public.is_superadmin()
         or exists (select 1 from public.events e where e.id = event_id and e.created_by = auth.uid() and public.is_staff()))
  with check (public.is_superadmin()
         or exists (select 1 from public.events e where e.id = event_id and e.created_by = auth.uid() and public.is_staff()));

-- ---------- Personas ----------
create policy people_select on public.people
  for select to authenticated using (public.can_view_person(id));
create policy people_insert on public.people
  for insert to authenticated with check (public.is_staff());
create policy people_update on public.people
  for update to authenticated
  using (public.can_view_person(id)) with check (public.can_view_person(id));
create policy people_delete on public.people
  for delete to authenticated using (public.is_superadmin());

-- ---------- Registros ----------
create policy registrations_select on public.registrations
  for select to authenticated using (public.can_manage_event(event_id));
create policy registrations_insert on public.registrations
  for insert to authenticated with check (public.can_manage_event(event_id));
create policy registrations_update on public.registrations
  for update to authenticated
  using (public.can_manage_event(event_id)) with check (public.can_manage_event(event_id));
create policy registrations_delete on public.registrations
  for delete to authenticated using (public.can_manage_event(event_id));

-- ---------- Información sensible (alergias / restricciones) ----------
create policy health_all on public.registration_health
  for all to authenticated
  using (public.can_view_health(event_id)) with check (public.can_view_health(event_id));

-- ---------- Historial ----------
create policy activity_select on public.activity_log
  for select to authenticated using (
    public.is_superadmin()
    or (event_id is not null and public.can_manage_event(event_id))
    or (entity = 'people'
        and public.can_view_person(case when entity = 'people' then entity_id::uuid end))
  );
-- Sin políticas de escritura: solo los triggers insertan.

-- Privilegios de tabla para el rol autenticado (RLS decide qué filas)
grant select, insert, update, delete on public.events, public.event_admins, public.people,
      public.registrations, public.registration_health to authenticated;
grant select, update on public.profiles to authenticated;
grant select on public.schools, public.activity_log to authenticated;
grant select, insert, update, delete on public.event_categories to authenticated;
grant usage, select on all sequences in schema public to authenticated;
