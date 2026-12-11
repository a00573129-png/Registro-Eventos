// Formulario público de inscripción (no requiere iniciar sesión)
// Solo usa dos funciones de la base de datos: public_event_form y public_register.
import { CONFIG } from './config.js';
import { TEMPLATES, DIETS, ALLERGENS, MODALITIES, STANDARD_FIELDS } from './constants.js';
import { esc, icon, refreshIcons, toast, fmtDate, fmtTime, isValidEmail, options } from './ui.js';

const sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const root = document.getElementById('app');
const token = new URLSearchParams(location.search).get('f');

const LABELS = { first_name: 'Nombre', last_name: 'Apellidos', position: 'Puesto', organization: 'Procedencia (escuela, empresa u organización)', ...STANDARD_FIELDS };
const TYPES = { email: 'email', phone: 'tel' };

function message(title, text, ic = 'info') {
  root.innerHTML = `<div class="pub-card" style="text-align:center">${icon(ic, 'icon-lg')}<h1 style="margin-top:12px">${esc(title)}</h1><p class="pub-desc">${text}</p></div>`;
  refreshIcons();
}

// Campos a pedir según el tipo de registro del evento
function fieldsFor(ev) {
  const t = TEMPLATES[ev.template];
  const labels = ev.form_config?.labels || {};
  if (t?.fields) return t.fields.map(([k, l]) => ({ key: k, label: labels[k] || l, required: true }));
  const std = ev.form_config?.standard || {};
  const req = new Set(ev.form_config?.public_required || ['first_name', 'last_name']);
  const keys = ['first_name', 'last_name', 'position', 'organization', ...['email', 'phone', 'institutional_id', 'program'].filter((k) => std[k]?.enabled)];
  return keys.map((k) => ({ key: k, label: labels[k] || LABELS[k], required: req.has(k) }));
}

const yesNo = (name) => `<div class="chips">
  <label class="chip-check"><input type="radio" name="${name}" value="true"><span>Sí</span></label>
  <label class="chip-check"><input type="radio" name="${name}" value="false" checked><span>No</span></label></div>`;

// Campos propios del evento (definidos por el organizador)
function customField(f) {
  const id = `c-${f.key}`; const req = f.required ? 'required' : '';
  const label = `<label for="${id}">${esc(f.label)}${f.required ? '<span class="req">*</span>' : ''}</label>`;
  const err = '<span class="error-text">Este dato es obligatorio.</span>';
  switch (f.type) {
    case 'textarea': return `<div class="field full">${label}<textarea class="input" id="${id}" data-cf="${esc(f.key)}" ${req}></textarea>${err}</div>`;
    case 'number': return `<div class="field">${label}<input class="input" type="number" id="${id}" data-cf="${esc(f.key)}" ${req}>${err}</div>`;
    case 'date': return `<div class="field">${label}<input class="input" type="date" id="${id}" data-cf="${esc(f.key)}" ${req}>${err}</div>`;
    case 'select': return `<div class="field">${label}<select class="input" id="${id}" data-cf="${esc(f.key)}" ${req}>${options(Object.fromEntries((f.options || []).map((o) => [o, o])), '', { placeholder: 'Selecciona' })}</select>${err}</div>`;
    case 'checkbox': return `<div class="field full"><label class="check"><input type="checkbox" data-cf="${esc(f.key)}"> ${esc(f.label)}</label></div>`;
    default: return `<div class="field">${label}<input class="input" id="${id}" data-cf="${esc(f.key)}" ${req}>${err}</div>`;
  }
}

function render(ev) {
  const fields = fieldsFor(ev);
  const custom = ev.form_config?.custom || [];
  const w = fmtDate(ev.event_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const when = w.charAt(0).toUpperCase() + w.slice(1);
  const hours = `${fmtTime(ev.start_time)}${ev.end_time ? ' a ' + fmtTime(ev.end_time) : ''} h`;
  const privacy = CONFIG.PRIVACY_URL ? ` Consulta el <a href="${esc(CONFIG.PRIVACY_URL)}" target="_blank" rel="noopener">aviso de privacidad</a>.` : '';

  root.innerHTML = `
    <section class="pub-card">
      <p class="eyebrow">${esc(ev.organizer || 'Registro a evento')}</p>
      <h1>${esc(ev.name)}</h1>
      <div class="pub-meta">
        <span>${icon('calendar-days')}<span>${esc(when)}</span></span>
        <span>${icon('clock')}${esc(hours)}</span>
        ${ev.venue ? `<span>${icon('map-pin')}${esc(ev.venue)}${ev.address ? `, ${esc(ev.address)}` : ''}</span>` : ''}
        <span>${icon('monitor-smartphone')}${esc(MODALITIES[ev.modality] || '')}</span>
      </div>
      ${ev.description ? `<p class="pub-desc">${esc(ev.description)}</p>` : ''}
      ${ev.attendee_instructions ? `<div class="notice">${icon('info')}<div>${esc(ev.attendee_instructions)}</div></div>` : ''}
    </section>

    <form class="pub-card" id="reg" novalidate>
      <h2>Tus datos</h2>
      <div class="fields">
        ${fields.map((f) => `<div class="field ${f.key === 'organization' ? 'full' : ''}"><label for="p-${f.key}">${esc(f.label)}${f.required ? '<span class="req">*</span>' : ''}</label>
          <input class="input" id="p-${f.key}" name="${f.key}" type="${TYPES[f.key] || 'text'}" ${f.required ? 'required' : ''} autocomplete="${{ program: 'off', first_name: 'given-name', last_name: 'family-name', email: 'email', phone: 'tel', organization: 'organization', position: 'organization-title' }[f.key] || 'off'}">
          <span class="error-text">${f.key === 'email' ? 'Escribe un correo válido.' : 'Este dato es obligatorio.'}</span></div>`).join('')}
        ${custom.map(customField).join('')}
      </div>

      ${ev.food_enabled ? `
      <h2 style="margin-top:32px">Alimentación</h2>
      <div class="fields">
        <div class="field"><span class="field-label">¿Requieres alimentos?</span>${yesNo('requires_food').replace('value="false" checked', 'value="false"').replace('value="true"', 'value="true" checked')}</div>
        <div class="field"><label for="p-diet">Tipo de alimentación</label><select class="input" id="p-diet" name="diet_type">${options(DIETS, '', { placeholder: 'Selecciona' })}</select></div>
        <div class="field full" id="diet-other" style="display:none"><label for="p-diet-other">Especifica</label><input class="input" id="p-diet-other" name="diet_other"></div>
        <div class="field full"><span class="field-label">¿Tienes alguna alergia alimentaria?</span>${yesNo('has_allergies')}</div>
        <div class="field full" id="allergy-box" style="display:none">
          <div class="chips">${ALLERGENS.map((a) => `<label class="chip-check"><input type="checkbox" name="allergies" value="${esc(a)}"><span>${esc(a)}</span></label>`).join('')}</div>
          <input class="input" name="allergies_other" placeholder="Otras alergias, separadas por coma" style="margin-top:8px">
        </div>
        <div class="field full"><span class="field-label">¿Hay alimentos que no consumas?</span>${yesNo('has_restrictions')}
          <span class="hint">Por motivos religiosos, culturales o personales. No es lo mismo que una alergia.</span></div>
        <div class="field full" id="restr-box" style="display:none"><label for="p-restr">¿Cuáles?</label><input class="input" id="p-restr" name="restrictions"></div>
      </div>` : ''}

      <div class="hp" aria-hidden="true"><label>No llenar<input name="website" tabindex="-1" autocomplete="off"></label></div>

      <label class="check" style="margin-top:24px"><input type="checkbox" name="consent" required>
        <span>Acepto que mis datos se utilicen únicamente para la organización de este evento.${privacy}</span></label>

      <div class="pub-actions"><button class="btn btn-primary" type="submit">${icon('send')} Registrarme</button></div>
    </form>
    <p class="pub-foot">${esc(CONFIG.INSTITUTION)}${ev.contact_info ? ` · Dudas: ${esc(ev.contact_info)}` : ''}</p>`;
  refreshIcons();

  const form = root.querySelector('#reg');
  const show = (name, box) => form.querySelectorAll(`[name=${name}]`).forEach((r) => r.addEventListener('change', () => {
    root.querySelector(box).style.display = form.querySelector(`[name=${name}]:checked`)?.value === 'true' ? '' : 'none';
  }));
  if (ev.food_enabled) {
    show('has_allergies', '#allergy-box'); show('has_restrictions', '#restr-box');
    form.diet_type.addEventListener('change', (e) => { root.querySelector('#diet-other').style.display = e.target.value === 'otra' ? '' : 'none'; });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let first = null;
    form.querySelectorAll('input.input, select.input[required], textarea.input[required]').forEach((inp) => {
      const empty = !inp.value.trim();
      const bad = (inp.required && empty) || (inp.type === 'email' && !empty && !isValidEmail(inp.value));
      inp.closest('.field')?.classList.toggle('has-error', bad);
      if (bad && !first) first = inp;
    });
    if (first) { first.focus(); toast('Revisa los datos marcados.', 'warn'); return; }
    if (!form.consent.checked) { toast('Debes aceptar el uso de tus datos para continuar.', 'warn'); return; }

    const data = {};
    fields.forEach((f) => { data[f.key] = form.elements[f.key].value.trim(); });
    data.custom_answers = {};
    form.querySelectorAll('[data-cf]').forEach((inp) => {
      data.custom_answers[inp.dataset.cf] = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' && inp.value !== '' ? Number(inp.value) : (inp.value.trim() || null);
    });
    data.website = form.website.value;
    data.consent = true;
    if (ev.food_enabled) {
      const val = (n) => form.querySelector(`[name=${n}]:checked`)?.value === 'true';
      data.requires_food = val('requires_food');
      data.diet_type = form.diet_type.value || null;
      data.diet_other = form.diet_other?.value || null;
      data.has_allergies = val('has_allergies');
      data.allergies = data.has_allergies ? [...form.querySelectorAll('[name=allergies]:checked')].map((c) => c.value)
        .concat((form.allergies_other.value || '').split(',').map((s) => s.trim()).filter(Boolean)) : [];
      if (data.has_allergies && !data.allergies.length) { toast('Indica tu alergia o marca "No".', 'warn'); return; }
      data.has_restrictions = val('has_restrictions');
      data.restrictions = data.has_restrictions ? form.restrictions.value : null;
    }

    const btn = form.querySelector('[type=submit]');
    btn.classList.add('is-loading');
    const { data: res, error } = await sb.rpc('public_register', { p_token: token, p: data });
    btn.classList.remove('is-loading');
    if (error) { toast(/Failed to fetch/i.test(error.message) ? 'Sin conexión. Intenta de nuevo.' : error.message, 'error', 7000); return; }
    done(ev, res, data);
  });
}

// Enlace al pase digital del asistente (el QR abre esta página)
const passUrl = (t) => `${location.origin}${location.pathname.replace(/[^/]*$/, '')}pase.html?t=${t}`;

function done(ev, res, data) {
  const url = res?.qr_token ? passUrl(res.qr_token) : '';
  let qr = '';
  if (window.qrcode && url) { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); qr = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); }
  const w = fmtDate(ev.event_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  root.innerHTML = `<section class="pub-card pub-done">
    ${icon('check-circle-2', 'icon-lg')}
    <h1 style="margin-top:12px">¡Registro completado!</h1>
    <p class="pub-desc">${esc(data.first_name)}, tu registro para <strong>${esc(ev.name)}</strong> quedó guardado.
    ${res?.status === 'pendiente' ? '<br>Tu lugar quedará confirmado por el equipo organizador.' : ''}</p>
    <div class="pub-meta" style="justify-items:center">
      <span>${icon('calendar-days')}${esc(w.charAt(0).toUpperCase() + w.slice(1))}</span>
      <span>${icon('clock')}${esc(fmtTime(ev.start_time))}${ev.end_time ? ' a ' + esc(fmtTime(ev.end_time)) : ''} h</span>
      ${ev.venue ? `<span>${icon('map-pin')}${esc(ev.venue)}</span>` : ''}
    </div>
    ${qr ? `<div class="qr">${qr}</div><p class="pub-desc">Este es tu pase de acceso. Al escanearlo verás tus datos y la información del evento. Preséntalo en la entrada.</p>
      <div class="pub-actions" style="justify-content:center"><a class="btn btn-primary" href="${esc(url)}">${icon('ticket')} Abrir mi pase</a></div>` : ''}
  </section>`;
  refreshIcons();
}

async function boot() {
  if (!token) { message('Enlace incompleto', 'Abre el enlace de registro completo que te compartieron.', 'link-2-off'); return; }
  const { data: ev, error } = await sb.rpc('public_event_form', { p_token: token });
  if (error) { message('No se pudo cargar', 'Revisa tu conexión e intenta de nuevo.', 'wifi-off'); return; }
  if (!ev) { message('Formulario no disponible', 'Este enlace no existe o el registro fue desactivado.', 'calendar-x'); return; }
  document.title = `Registro: ${ev.name} · ${CONFIG.INSTITUTION}`;
  if (ev.is_full) { message('Cupo lleno', `El evento <strong>${esc(ev.name)}</strong> alcanzó su capacidad máxima.`, 'users'); return; }
  if (!ev.is_open) { message('Registro cerrado', `El registro para <strong>${esc(ev.name)}</strong> ya no está disponible.`, 'lock'); return; }
  render(ev);
}

boot();
