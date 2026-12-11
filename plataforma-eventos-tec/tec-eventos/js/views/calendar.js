// Calendario institucional (FullCalendar) conectado a la base de datos
import { state, canManage, category, schoolName, staffName } from '../state.js';
import { listEvents, subscribe } from '../data.js';
import { esc, icon, refreshIcons, options, modal, fmtDate, fmtTime, fmtNum, debounce } from '../ui.js';
import { MODALITIES, TEC_BLUE } from '../constants.js';

export async function render(el) {
  let events = []; let admins = [];
  const f = { school: '', cat: '', admin: '' };

  el.innerHTML = `
    <header class="page-header">
      <div><p class="eyebrow">Calendario institucional</p><h1>Calendario</h1>
        <p class="lead">Todos los eventos registrados en la plataforma. Selecciona un evento para ver su ficha.</p></div>
      <div class="page-actions"><a class="btn btn-primary" href="#/eventos/nuevo">${icon('plus')} Nuevo evento</a></div>
    </header>
    <div class="toolbar">
      <div class="field"><label for="c-school">Escuela o área organizadora</label><select class="input" id="c-school">${options(state.schools, '', { placeholder: 'Todas' })}</select></div>
      <div class="field"><label for="c-cat">Categoría</label><select class="input" id="c-cat">${options(state.categories, '', { placeholder: 'Todas' })}</select></div>
      <div class="field"><label for="c-admin">Administrador responsable</label><select class="input" id="c-admin">${options(state.staff.filter((s) => s.active).map((s) => ({ id: s.id, name: s.full_name || s.email })), '', { placeholder: 'Todos' })}</select></div>
    </div>
    <div id="cal"></div>
    <div class="legend" id="legend"></div>`;
  refreshIcons();

  const colorOf = (e) => category(e.category_id)?.color || TEC_BLUE;
  const visible = () => events.filter((e) =>
    (!f.school || e.school_id === Number(f.school)) &&
    (!f.cat || e.category_id === Number(f.cat)) &&
    (!f.admin || e.created_by === f.admin || admins.some((a) => a.event_id === e.id && a.user_id === f.admin)));

  const toFc = (e) => ({
    id: e.id, title: e.name,
    start: `${e.event_date}T${e.start_time}`,
    end: e.end_time ? `${e.event_date}T${e.end_time}` : undefined,
    backgroundColor: colorOf(e), borderColor: colorOf(e), textColor: '#FFFFFF',
  });

  const narrow = window.matchMedia('(max-width: 640px)').matches;
  const cal = new window.FullCalendar.Calendar(el.querySelector('#cal'), {
    locale: 'es',
    initialView: narrow ? 'listMonth' : 'dayGridMonth',
    headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,listMonth' },
    buttonText: { today: 'Hoy', month: 'Mes', week: 'Semana', list: 'Agenda' },
    views: { listMonth: { noEventsContent: 'No hay eventos en este periodo' } },
    height: 'auto', firstDay: 1, eventDisplay: 'block', nowIndicator: true, dayMaxEvents: 3,
    slotMinTime: '06:00:00', slotMaxTime: '23:00:00', allDaySlot: false,
    eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    events: (_info, success) => success(visible().map(toFc)),
    eventClick: (info) => { info.jsEvent.preventDefault(); openCard(events.find((e) => e.id === info.event.id)); },
  });
  cal.render();

  function openCard(e) {
    const manage = canManage(e, admins);
    const cat = category(e.category_id);
    const avail = e.has_capacity_limit ? Math.max(0, e.capacity - e.counts.registered) : null;
    const rows = [
      ['Fecha', fmtDate(e.event_date)], ['Horario', `${fmtTime(e.start_time)}${e.end_time ? ' – ' + fmtTime(e.end_time) : ''}`],
      ['Lugar', e.venue], ['Modalidad', MODALITIES[e.modality]], ['Organizador', e.organizer_name || staffName(e.created_by)],
      ['Escuela responsable', e.school_id ? schoolName(e.school_id) : null], ['Categoría', cat?.name],
      ['Personas registradas', fmtNum(e.counts.registered)],
      ['Capacidad disponible', avail === null ? 'Sin límite' : `${fmtNum(avail)} de ${fmtNum(e.capacity)}`],
      ['Requerimientos especiales', e.special_requirements],
    ].filter((r) => r[1]);
    modal({
      title: e.name, subtitle: cat?.name || 'Evento', size: 'lg',
      body: `${e.description ? `<p style="font-size:1.0625rem;color:var(--ink-2)">${esc(e.description)}</p>` : ''}
        <dl class="dl">${rows.map(([l, v]) => `<dt>${esc(l)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`,
      footer: `<button class="btn" data-close>Cerrar</button>
        <a class="btn" href="#/eventos/${e.id}" data-close>${icon('eye')} Ver ficha</a>
        ${manage ? `<a class="btn btn-primary" href="#/eventos/${e.id}/asistentes" data-close>${icon('users')} Gestionar asistentes</a>` : ''}`,
    });
  }

  function legend() {
    const used = new Set(visible().map((e) => e.category_id));
    el.querySelector('#legend').innerHTML = state.categories.filter((c) => used.has(c.id))
      .map((c) => `<span><i class="cat-dot" style="background:${esc(c.color)}"></i>${esc(c.name)}</span>`).join('')
      + (visible().some((e) => !e.category_id) ? `<span><i class="cat-dot" style="background:${TEC_BLUE}"></i>Sin categoría</span>` : '');
  }

  async function load() { ({ events, admins } = await listEvents()); cal.refetchEvents(); legend(); }
  for (const [id, k] of [['c-school', 'school'], ['c-cat', 'cat'], ['c-admin', 'admin']]) {
    el.querySelector(`#${id}`).addEventListener('change', (e) => { f[k] = e.target.value; cal.refetchEvents(); legend(); });
  }
  await load();
  const unsubs = [subscribe('events', null, debounce(() => load().catch(() => {}), 600)), subscribe('registrations', null, debounce(() => load().catch(() => {}), 1500))];
  return () => { unsubs.forEach((u) => u()); cal.destroy(); };
}
