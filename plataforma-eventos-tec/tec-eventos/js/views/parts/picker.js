// Selector de evento para las secciones Registro de asistentes y Asistencia
import { canManage } from '../../state.js';
import { listEvents, getEvent, listRegistrations, canViewHealth, subscribe } from '../../data.js';
import { esc, icon, refreshIcons, fmtDate, todayISO, emptyHTML, debounce, loadingHTML } from '../../ui.js';
import { navigate } from '../../router.js';

export async function renderWithPicker(el, params, { base, eyebrow, title, lead, renderPart }) {
  const { events, admins } = await listEvents();
  const t = todayISO();
  const mine = events.filter((e) => canManage(e, admins))
    .sort((a, b) => {
      const fa = a.event_date >= t; const fb = b.event_date >= t;
      if (fa !== fb) return fa ? -1 : 1;
      return fa ? a.event_date.localeCompare(b.event_date) : b.event_date.localeCompare(a.event_date);
    });

  const opt = (e) => `<option value="${e.id}" ${e.id === params.id ? 'selected' : ''}>${esc(e.name)} · ${esc(fmtDate(e.event_date, { day: 'numeric', month: 'short', year: 'numeric' }))}</option>`;
  const up = mine.filter((e) => e.event_date >= t); const past = mine.filter((e) => e.event_date < t);

  el.innerHTML = `
    <header class="page-header">
      <div><p class="eyebrow">${esc(eyebrow)}</p><h1>${esc(title)}</h1><p class="lead">${lead}</p></div>
    </header>
    ${mine.length ? `<div class="toolbar"><div class="field grow" style="max-width:720px"><label for="pick">Evento</label>
      <select class="input" id="pick"><option value="">Selecciona un evento…</option>
        ${up.length ? `<optgroup label="Próximos">${up.map(opt).join('')}</optgroup>` : ''}
        ${past.length ? `<optgroup label="Realizados">${past.map(opt).join('')}</optgroup>` : ''}
      </select></div>
      <div id="pick-link" style="padding-bottom:4px"></div></div>` : ''}
    <div id="part"></div>`;
  refreshIcons();

  const box = el.querySelector('#part');
  if (!mine.length) {
    box.innerHTML = emptyHTML({ ic: 'calendar-x', title: 'No administras eventos todavía', text: 'Crea un evento o pide a su responsable que te asigne como administrador.', action: `<a class="btn btn-primary" href="#/eventos/nuevo">${icon('plus')} Crear evento</a>` });
    refreshIcons(); return null;
  }
  el.querySelector('#pick').addEventListener('change', (e) => navigate(e.target.value ? `${base}/${e.target.value}` : base));

  if (!params.id) {
    box.innerHTML = emptyHTML({ ic: 'mouse-pointer-click', title: 'Selecciona un evento', text: 'Elige el evento en la lista superior para continuar.' });
    refreshIcons(); return null;
  }
  box.innerHTML = loadingHTML();
  const res = await getEvent(params.id);
  if (!res || !canManage(res.event, res.admins)) {
    box.innerHTML = `<div class="notice danger">${icon('lock')}<div>No tienes acceso a este evento.</div></div>`; refreshIcons(); return null;
  }
  const ctx = { event: res.event, admins: res.admins, ui: {}, regs: [], healthAllowed: false };
  [ctx.regs, ctx.healthAllowed] = await Promise.all([listRegistrations(params.id), canViewHealth(params.id)]);
  el.querySelector('#pick-link').innerHTML = `<a class="btn btn-ghost" href="#/eventos/${params.id}">${icon('external-link')} Ver ficha del evento</a>`;
  let part = null;
  ctx.reload = async () => { ctx.regs = await listRegistrations(params.id); if (part?.redraw) part.redraw(); else part = renderPart(box, ctx); };
  part = renderPart(box, ctx);
  refreshIcons();
  return subscribe('registrations', `event_id=eq.${params.id}`, debounce(() => ctx.reload().catch(() => {}), 700));
}
