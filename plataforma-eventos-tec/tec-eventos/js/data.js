// Capa de acceso a datos (Supabase). Todas las consultas pasan por RLS.
import { sb } from './supabase.js';
import { CONFIG } from './config.js';

const one = (x) => (Array.isArray(x) ? x[0] ?? null : x ?? null);
const check = ({ data, error }) => { if (error) throw error; return data; };

// Supabase limita cada respuesta (1000 filas por defecto): se pagina automáticamente
export async function fetchAll(build, pageSize = 1000) {
  const out = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await build().range(from, from + pageSize - 1);
    if (error) throw error;
    out.push(...data);
    if (data.length < pageSize) break;
  }
  return out;
}

// ---------------------------------------------------------------- Eventos
export async function listEvents() {
  const [events, counts, admins] = await Promise.all([
    fetchAll(() => sb.from('events').select('*').order('event_date', { ascending: false }).order('start_time')),
    sb.rpc('event_counts').then(check),
    fetchAll(() => sb.from('event_admins').select('event_id, user_id, can_view_sensitive')),
  ]);
  const byId = Object.fromEntries(counts.map((c) => [c.event_id, c]));
  return {
    events: events.map((e) => ({ ...e, counts: byId[e.id] || { registered: 0, confirmed: 0, attended: 0 } })),
    admins,
  };
}

export async function getEvent(id) {
  const [ev, admins, counts] = await Promise.all([
    sb.from('events').select('*').eq('id', id).maybeSingle().then(check),
    sb.from('event_admins').select('*').eq('event_id', id).then(check),
    sb.rpc('event_counts').then(check),
  ]);
  if (!ev) return null;
  ev.counts = counts.find((c) => c.event_id === id) || { registered: 0, confirmed: 0, attended: 0 };
  return { event: ev, admins };
}

export async function saveEvent(payload, id) {
  if (id) return check(await sb.from('events').update(payload).eq('id', id).select().single());
  const { data: { user } } = await sb.auth.getUser();
  return check(await sb.from('events').insert({ ...payload, created_by: user.id }).select().single());
}

export const deleteEvent = async (id) => check(await sb.from('events').delete().eq('id', id).select('id'));

export async function uploadEventImage(file) {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
  const path = `${new Date().getFullYear()}/${crypto.randomUUID()}.${ext}`;
  check(await sb.storage.from(CONFIG.IMAGES_BUCKET).upload(path, file, { cacheControl: '3600', upsert: false }));
  return path;
}
export const imageUrl = (path) => path ? sb.storage.from(CONFIG.IMAGES_BUCKET).getPublicUrl(path).data.publicUrl : null;

// Sincroniza asignaciones: list = [{user_id, can_view_sensitive}]
export async function setEventAdmins(eventId, list, current) {
  const want = new Map(list.map((a) => [a.user_id, a]));
  const have = new Map(current.map((a) => [a.user_id, a]));
  const toDelete = [...have.keys()].filter((k) => !want.has(k));
  const toUpsert = list.filter((a) => !have.has(a.user_id) || have.get(a.user_id).can_view_sensitive !== a.can_view_sensitive)
    .map((a) => ({ event_id: eventId, user_id: a.user_id, can_view_sensitive: a.can_view_sensitive }));
  if (toDelete.length) check(await sb.from('event_admins').delete().eq('event_id', eventId).in('user_id', toDelete));
  if (toUpsert.length) check(await sb.from('event_admins').upsert(toUpsert));
}

// ---------------------------------------------------------------- Registros
export async function listRegistrations(eventId) {
  const rows = await fetchAll(() => sb.from('registrations')
    .select('*, person:people(*), health:registration_health(*)')
    .eq('event_id', eventId).order('created_at'));
  return rows.map((r) => ({ ...r, person: one(r.person), health: one(r.health) }));
}

export const canViewHealth = async (eventId) => check(await sb.rpc('can_view_health', { p_event: eventId }));

export const registerAttendee = async (eventId, person, registration, health) =>
  check(await sb.rpc('register_attendee', { p_event: eventId, p_person: person, p_registration: registration, p_health: health }));

export async function updateRegistration(reg, person, registration, health, healthAllowed) {
  check(await sb.from('people').update(person).eq('id', reg.person_id));
  check(await sb.from('registrations').update(registration).eq('id', reg.id));
  if (healthAllowed && health) {
    check(await sb.from('registration_health').upsert({ registration_id: reg.id, event_id: reg.event_id, ...health }));
  }
}

export const setStatus = async (ids, status) =>
  check(await sb.from('registrations').update({ status }).in('id', ids).select('id'));

export const deleteRegistrations = async (ids) =>
  check(await sb.from('registrations').delete().in('id', ids).select('id'));

export async function importRows(eventId, rows, mode = 'skip', onProgress) {
  const total = { inserted: 0, updated: 0, duplicates: 0, rejected: [] };
  const size = 400;
  for (let i = 0; i < rows.length; i += size) {
    const chunk = rows.slice(i, i + size);
    const res = check(await sb.rpc('import_registrations', { p_event: eventId, p_rows: chunk, p_on_duplicate: mode }));
    total.inserted += res.inserted; total.updated += res.updated; total.duplicates += res.duplicates;
    total.rejected.push(...res.rejected);
    onProgress && onProgress(Math.min(i + size, rows.length), rows.length);
  }
  return total;
}

export const checkInByToken = async (token, eventId = null) => one(check(await sb.rpc('check_in_by_token', { p_token: token, p_event: eventId })));

// ---------------------------------------------------------------- Historial
export async function registrationHistory(reg) {
  return check(await sb.from('activity_log').select('*')
    .or(`and(entity.eq.registrations,entity_id.eq.${reg.id}),and(entity.eq.registration_health,entity_id.eq.${reg.id}),and(entity.eq.people,entity_id.eq.${reg.person_id})`)
    .order('occurred_at', { ascending: false }).limit(200));
}

export async function activityLog({ page = 0, size = 50, entity, eventId, from, to } = {}) {
  let q = sb.from('activity_log').select('*', { count: 'exact' }).order('occurred_at', { ascending: false });
  if (entity) q = q.eq('entity', entity);
  if (eventId) q = q.eq('event_id', eventId);
  if (from) q = q.gte('occurred_at', `${from}T00:00:00`);
  if (to) q = q.lte('occurred_at', `${to}T23:59:59`);
  const { data, error, count } = await q.range(page * size, page * size + size - 1);
  if (error) throw error;
  return { rows: data, count };
}

// ---------------------------------------------------------------- Dashboard
export const dashboardStats = async ({ from = null, to = null, eventId = null, schoolId = null } = {}) =>
  check(await sb.rpc('dashboard_stats', { p_from: from, p_to: to, p_event: eventId, p_school: schoolId ? Number(schoolId) : null }));

// ---------------------------------------------------------------- Administradores
export async function adminAction(action, payload = {}) {
  const { data, error } = await sb.functions.invoke('admin-users', {
    body: { action, redirect_to: `${location.origin}${location.pathname}`, ...payload },
  });
  if (error) {
    // Extrae el mensaje devuelto por la función
    let msg = error.message;
    try { const j = await error.context.json(); msg = j.error || msg; } catch { /* sin cuerpo */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export const updateProfile = async (id, patch) =>
  check(await sb.from('profiles').update(patch).eq('id', id).select().single());

export const assignmentsForUser = async (userId) =>
  check(await sb.from('event_admins').select('event_id, can_view_sensitive').eq('user_id', userId));

// Asigna eventos a un administrador: list = [{event_id, can_view_sensitive}]
export async function setUserAssignments(userId, list, current) {
  const want = new Map(list.map((a) => [a.event_id, a]));
  const toDelete = current.filter((a) => !want.has(a.event_id)).map((a) => a.event_id);
  const toUpsert = list.filter((a) => {
    const c = current.find((x) => x.event_id === a.event_id);
    return !c || c.can_view_sensitive !== a.can_view_sensitive;
  }).map((a) => ({ event_id: a.event_id, user_id: userId, can_view_sensitive: a.can_view_sensitive }));
  if (toDelete.length) check(await sb.from('event_admins').delete().eq('user_id', userId).in('event_id', toDelete));
  if (toUpsert.length) check(await sb.from('event_admins').upsert(toUpsert));
}

// ---------------------------------------------------------------- Lugares
// Agrega un lugar al catálogo si no existe (ignora duplicados)
export async function ensureVenue(name) {
  const n = String(name || '').trim();
  if (!n) return;
  const { error } = await sb.from('venues').insert({ name: n });
  if (error && error.code !== '23505' && !/does not exist|schema cache/i.test(error.message)) throw error;
}
export const updateVenue = async (id, patch) => check(await sb.from('venues').update(patch).eq('id', id));
export const deleteVenue = async (id) => check(await sb.from('venues').delete().eq('id', id));

// ---------------------------------------------------------------- Categorías
export const saveCategory = async (cat) => cat.id
  ? check(await sb.from('event_categories').update({ name: cat.name, color: cat.color, active: cat.active }).eq('id', cat.id).select().single())
  : check(await sb.from('event_categories').insert({ name: cat.name, color: cat.color }).select().single());

export const deleteCategory = async (id) => check(await sb.from('event_categories').delete().eq('id', id));

// ---------------------------------------------------------------- Tiempo real
export function subscribe(table, filter, cb) {
  const ch = sb.channel(`rt-${table}-${filter || 'all'}-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, cb)
    .subscribe();
  return () => sb.removeChannel(ch);
}
