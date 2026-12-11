-- =====================================================================
-- 04 · ALMACENAMIENTO DE IMÁGENES Y SINCRONIZACIÓN EN TIEMPO REAL
-- =====================================================================

-- Bucket de imágenes de eventos (lectura pública de la imagen; escritura solo personal)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-images', 'event-images', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "event_images_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'event-images' and public.is_staff());

create policy "event_images_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'event-images' and (owner = auth.uid() or public.is_superadmin()));

create policy "event_images_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'event-images' and (owner = auth.uid() or public.is_superadmin()));

-- Tiempo real: los cambios en registros y eventos se transmiten a los
-- administradores conectados (Realtime respeta las políticas RLS).
alter publication supabase_realtime add table public.registrations;
alter publication supabase_realtime add table public.events;
