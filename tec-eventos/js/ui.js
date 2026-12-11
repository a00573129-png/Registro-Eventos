// Utilidades de interfaz: escape, íconos, avisos, modales, formatos
import { STATUS } from './constants.js';
import { CONFIG } from './config.js';

export const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const icon = (name, cls = '') => `<i data-lucide="${name}" class="icon ${cls}" aria-hidden="true"></i>`;

export function refreshIcons() {
  if (window.lucide) window.lucide.createIcons({ attrs: { 'stroke-width': 1.75 } });
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function debounce(fn, ms = 250) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// ---------- Avisos ----------
export function toast(message, type = 'ok', ms = 4200) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const ic = { ok: 'check-circle-2', error: 'alert-octagon', warn: 'alert-triangle', info: 'info' }[type] || 'info';
  el.innerHTML = `${icon(ic)}<div>${esc(message)}</div>`;
  box.appendChild(el);
  refreshIcons();
  setTimeout(() => el.remove(), ms);
}

// Traduce errores de Supabase/PostgreSQL a mensajes comprensibles
export function errMsg(error) {
  if (!error) return 'Ocurrió un error inesperado.';
  const m = error.message || String(error);
  if (error.code === '42501' || /row-level security|permission denied/i.test(m)) return 'No tienes permiso para realizar esta acción.';
  if (error.code === '23505' && /people_email/i.test(m)) return 'Ya existe otra persona con ese correo electrónico.';
  if (error.code === '23505') return m.includes('registrada') ? m : 'El registro ya existe.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'No hay conexión con el servidor. Revisa tu conexión a internet.';
  if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
  if (/Email not confirmed/i.test(m)) return 'Tu correo aún no ha sido confirmado. Revisa tu bandeja de entrada.';
  if (/User is banned/i.test(m)) return 'Tu cuenta está desactivada. Contacta al superadministrador.';
  if (/Password should be/i.test(m)) return 'La contraseña debe tener al menos 8 caracteres.';
  if (/events_time_order/.test(m)) return 'La hora de finalización debe ser posterior a la de inicio.';
  if (/events_capacity_required/.test(m)) return 'Indica la capacidad máxima si el evento tiene cupo limitado.';
  return m;
}

// ---------- Botones ----------
export function setBusy(btn, busy, label) {
  if (!btn) return;
  if (busy) { btn.dataset.label = btn.innerHTML; btn.classList.add('is-loading'); if (label) btn.textContent = label; }
  else { btn.classList.remove('is-loading'); if (btn.dataset.label) btn.innerHTML = btn.dataset.label; refreshIcons(); }
}

// ---------- Modales ----------
export function modal({ title, body = '', footer = '', size = '', subtitle = '', onClose } = {}) {
  const back = document.createElement('div');
  back.className = 'modal-backdrop';
  back.innerHTML = `
    <div class="modal ${size}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head">
        <div>${subtitle ? `<p class="eyebrow">${esc(subtitle)}</p>` : ''}<h2 id="modal-title">${esc(title)}</h2></div>
        <button class="btn btn-ghost btn-icon" data-close aria-label="Cerrar">${icon('x')}</button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  document.body.appendChild(back);
  document.body.style.overflow = 'hidden';
  const close = () => {
    back.remove();
    if (!document.querySelector('.modal-backdrop')) document.body.style.overflow = '';
    document.removeEventListener('keydown', onKey);
    onClose && onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape' && document.querySelector('.modal-backdrop:last-of-type') === back) close(); };
  document.addEventListener('keydown', onKey);
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  back.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
  refreshIcons();
  const first = back.querySelector('input:not([type=hidden]), select, textarea');
  if (first) setTimeout(() => first.focus(), 30);
  return { el: back, close, $: (s) => back.querySelector(s), $$: (s) => Array.from(back.querySelectorAll(s)) };
}

export function confirmDialog({ title = '¿Confirmar acción?', message = '', confirmText = 'Confirmar', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({
      title,
      body: `<p>${message}</p>`,
      footer: `<button class="btn" data-close>Cancelar</button>
               <button class="btn ${danger ? 'btn-danger solid' : 'btn-primary'}" data-ok>${esc(confirmText)}</button>`,
      onClose: () => { if (!done) resolve(false); },
    });
    m.$('[data-ok]').addEventListener('click', () => { done = true; m.close(); resolve(true); });
    setTimeout(() => m.$('[data-ok]').focus(), 40);
  });
}

// ---------- Estados ----------
export const loadingHTML = (text = 'Cargando…') => `<div class="loading"><span class="spinner"></span>${esc(text)}</div>`;

export function emptyHTML({ ic = 'inbox', title, text = '', action = '' }) {
  return `<div class="empty">${icon(ic)}<h3>${esc(title)}</h3>${text ? `<p>${text}</p>` : ''}${action}</div>`;
}

export const statusBadge = (s) => `<span class="badge st-${esc(s)}">${esc(STATUS[s] || s)}</span>`;

// ---------- Formatos ----------
const tz = CONFIG.TIMEZONE;
export function parseDate(d) {
  if (!d) return null;
  if (d instanceof Date) return d;
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) { const [y, m, day] = d.split('-').map(Number); return new Date(y, m - 1, day); }
  return new Date(d);
}
export const fmtDate = (d, opts = { day: 'numeric', month: 'long', year: 'numeric' }) =>
  d ? new Intl.DateTimeFormat('es-MX', opts).format(parseDate(d)) : '—';
export const fmtDateShort = (d) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtTime = (t) => (t ? String(t).slice(0, 5) : '');
export const fmtDateTime = (ts) => ts
  ? new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: tz }).format(new Date(ts)) : '—';
export const fmtNum = (n) => new Intl.NumberFormat('es-MX').format(n ?? 0);
export const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
export const todayISO = () => {
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
// Detecta la escuela del Tec a partir de un texto libre (procedencia). null = vacío, 5 = otra / externa
export function schoolFromText(v) {
  const n = String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  if (!n) return null;
  if (/^en$|negocio/.test(n)) return 1;
  if (/^ehe$|humanidad|educacion/.test(n)) return 2;
  if (/^ecsg$|ciencias sociales|gobierno/.test(n)) return 3;
  if (/^eic$|ingenier|ciencias/.test(n)) return 4;
  return 5;
}

export const fullName = (p) => p ? `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() : '';

export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9@._-]+/g, ' ').trim();

export const isValidEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || '').trim());

// Construye <option> a partir de un objeto {valor: etiqueta} o arreglo [{id,name}]
export function options(src, selected, { placeholder } = {}) {
  let out = placeholder !== undefined ? `<option value="">${esc(placeholder)}</option>` : '';
  const entries = Array.isArray(src) ? src.map((x) => [x.id, x.name]) : Object.entries(src);
  for (const [v, l] of entries) out += `<option value="${esc(v)}" ${String(v) === String(selected ?? '') ? 'selected' : ''}>${esc(l)}</option>`;
  return out;
}

// Lee un formulario a objeto (checkbox => boolean, vacío => null)
export function readForm(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') {
      if (el.dataset.multi !== undefined) { (out[el.name] ||= []); if (el.checked) out[el.name].push(el.value); }
      else out[el.name] = el.checked;
    } else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
    else if (el.type === 'file') continue;
    else out[el.name] = el.value.trim() === '' ? null : el.value.trim();
  }
  return out;
}

// Validación de obligatorios: marca campos y devuelve true/false
export function validateRequired(form) {
  let ok = true; let firstBad = null;
  form.querySelectorAll('[required]').forEach((el) => {
    const field = el.closest('.field');
    const bad = !el.value.trim() || (el.type === 'email' && !isValidEmail(el.value));
    if (field) field.classList.toggle('has-error', bad);
    if (bad) { ok = false; firstBad ||= el; }
  });
  if (firstBad) firstBad.focus();
  return ok;
}

// Menús desplegables (delegación global)
document.addEventListener('click', (e) => {
  const trigger = e.target.closest('[data-dropdown]');
  document.querySelectorAll('.dropdown.open').forEach((d) => { if (!d.contains(e.target) || e.target.closest('.dropdown-menu button, .dropdown-menu a')) d.classList.remove('open'); });
  if (trigger) { trigger.closest('.dropdown').classList.toggle('open'); }
});
