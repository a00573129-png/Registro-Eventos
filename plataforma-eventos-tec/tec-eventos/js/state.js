// Estado de sesión y catálogos compartidos
import { sb } from './supabase.js';

export const state = {
  session: null,
  profile: null,      // perfil del usuario actual
  schools: [],        // [{id, code, name}]
  categories: [],     // [{id, name, color, active}]
  staff: [],          // directorio de administradores [{id, full_name, email, role, school_id, active}]
  venues: [],         // lugares [{id, name, active}]
};

// Escuelas para clasificar asistentes (excluye áreas organizadoras como Admisiones)
export const attendeeSchools = () => state.schools.filter((s) => s.for_attendees !== false);

export const isSuper = () => state.profile?.role === 'superadmin';
export const me = () => state.profile?.id;

export const schoolName = (id) => state.schools.find((s) => s.id === Number(id))?.name ?? 'Sin escuela';
export const schoolCode = (id) => state.schools.find((s) => s.id === Number(id))?.code ?? '—';
export const category = (id) => state.categories.find((c) => c.id === Number(id));
export const staffName = (id) => {
  const s = state.staff.find((p) => p.id === id);
  return s ? (s.full_name || s.email) : '—';
};

export async function loadProfile() {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) { state.profile = null; return null; }
  const { data, error } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (error) throw error;
  state.profile = data;
  return data;
}

export async function loadCatalogs() {
  const [schools, cats, staff] = await Promise.all([
    sb.from('schools').select('*').order('sort_order'),
    sb.from('event_categories').select('*').order('name'),
    sb.from('profiles').select('id, full_name, email, role, school_id, active, created_at').order('full_name'),
  ]);
  for (const r of [schools, cats, staff]) if (r.error) throw r.error;
  state.schools = schools.data;
  state.categories = cats.data;
  state.staff = staff.data;
  // Lugares (script 10). Si aún no existe la tabla, la lista queda vacía y se puede escribir libremente.
  const venues = await sb.from('venues').select('*').order('name');
  state.venues = venues.error ? [] : venues.data;
}

// ¿El usuario actual puede administrar el evento? (la BD lo valida de nuevo)
export function canManage(event, assignments = []) {
  if (!event || !state.profile) return false;
  if (isSuper()) return true;
  if (event.created_by === state.profile.id) return true;
  return assignments.some((a) => a.event_id === event.id && a.user_id === state.profile.id);
}
