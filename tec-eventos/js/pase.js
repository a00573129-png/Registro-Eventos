// Pase digital del asistente: se abre al escanear su código QR con el celular.
// Muestra sus datos de registro y la información del evento. No requiere iniciar sesión.
import { CONFIG } from './config.js';
import { MODALITIES } from './constants.js';
import { esc, icon, refreshIcons, fmtDate, fmtTime, fmtDateTime } from './ui.js';

const sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const root = document.getElementById('app');
const token = new URLSearchParams(location.search).get('t');

const STATUS_TEXT = {
  registrado: 'Registro recibido', pendiente: 'Pendiente de confirmación', confirmado: 'Asistencia confirmada',
  asistio: 'Asistencia registrada', no_asistio: 'No asistió', cancelo: 'Registro cancelado',
};

function message(title, text, ic) {
  root.innerHTML = `<div class="pub-card" style="text-align:center">${icon(ic, 'icon-lg')}<h1 style="margin-top:12px">${esc(title)}</h1><p class="pub-desc">${esc(text)}</p></div>`;
  refreshIcons();
}

async function boot() {
  if (!token) { message('Pase no válido', 'Abre el enlace o escanea el código QR que recibiste al registrarte.', 'qr-code'); return; }
  const { data: p, error } = await sb.rpc('public_pass', { p_token: token });
  if (error) { message('No se pudo cargar', 'Revisa tu conexión e intenta de nuevo.', 'wifi-off'); return; }
  if (!p) { message('Pase no encontrado', 'Este registro no existe o fue eliminado por el organizador.', 'search-x'); return; }
  document.title = `Pase: ${p.event_name} · ${CONFIG.INSTITUTION}`;

  const w = fmtDate(p.event_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const when = w.charAt(0).toUpperCase() + w.slice(1);
  const hours = `${fmtTime(p.start_time)}${p.end_time ? ' a ' + fmtTime(p.end_time) : ''} h`;
  let qr = '';
  if (window.qrcode) { const q = window.qrcode(0, 'M'); q.addData(location.href); q.make(); qr = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); }
  const cancelled = p.status === 'cancelo';

  root.innerHTML = `
    <section class="pub-card pub-done">
      <p class="eyebrow">${esc(p.organizer || 'Pase de acceso')}</p>
      <h1>${esc(p.first_name)} ${esc(p.last_name)}</h1>
      <p class="pub-desc"><strong>${esc(STATUS_TEXT[p.status] || p.status)}</strong>${p.checked_in_at ? ` · Llegada: ${esc(fmtDateTime(p.checked_in_at))}` : ''}</p>
      ${!cancelled && qr ? `<div class="qr">${qr}</div><p class="pub-desc">Presenta este código en la entrada del evento.</p>` : ''}
    </section>
    <section class="pub-card">
      <h2>${esc(p.event_name)}</h2>
      <div class="pub-meta">
        <span>${icon('calendar-days')}${esc(when)}</span>
        <span>${icon('clock')}${esc(hours)}</span>
        ${p.venue ? `<span>${icon('map-pin')}${esc(p.venue)}${p.address ? `, ${esc(p.address)}` : ''}</span>` : ''}
        <span>${icon('monitor-smartphone')}${esc(MODALITIES[p.modality] || '')}</span>
        ${p.virtual_url && p.modality !== 'presencial' ? `<span>${icon('link')}<a href="${esc(p.virtual_url)}" target="_blank" rel="noopener">Enlace de la sesión virtual</a></span>` : ''}
      </div>
      ${p.instructions ? `<div class="notice">${icon('info')}<div>${esc(p.instructions)}</div></div>` : ''}
      ${p.contact_info ? `<p class="pub-desc">Dudas: ${esc(p.contact_info)}</p>` : ''}
    </section>
    <p class="pub-foot">${esc(CONFIG.INSTITUTION)} · Guarda este enlace en tus favoritos o toma una captura de pantalla.</p>`;
  refreshIcons();
}

boot();
