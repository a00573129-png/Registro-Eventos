-- =====================================================================
-- 05 · DATOS INICIALES (catálogos)
-- =====================================================================

insert into public.schools (id, code, name, sort_order) values
  (1, 'EN',   'Escuela de Negocios', 1),
  (2, 'EHE',  'Escuela de Humanidades y Educación', 2),
  (3, 'ECSG', 'Escuela de Ciencias Sociales y Gobierno', 3),
  (4, 'EIC',  'Escuela de Ingeniería y Ciencias', 4),
  (5, 'EXT',  'Otra / Externo', 5)
on conflict (id) do update set code = excluded.code, name = excluded.name, sort_order = excluded.sort_order;

insert into public.event_categories (name, color) values
  ('Conferencia',            '#0834A4'),
  ('Académico',              '#0039A6'),
  ('Desayuno institucional', '#4F6BB5'),
  ('Taller',                 '#1F2937'),
  ('Ceremonia',              '#6B7280'),
  ('Networking',             '#2D4A8A')
on conflict (name) do nothing;

-- ---------------------------------------------------------------------
-- PRIMER SUPERADMINISTRADOR
-- 1) En Supabase > Authentication > Users > "Add user", cree el usuario
--    con su correo institucional y una contraseña segura.
-- 2) Reemplace el correo y ejecute:
--
-- update public.profiles
--    set role = 'superadmin', active = true, full_name = 'Nombre Apellido'
--  where email = 'correo@tec.mx';
-- ---------------------------------------------------------------------
