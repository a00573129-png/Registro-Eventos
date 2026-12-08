// Listado de eventos con búsqueda y filtros
import { state, canManage, category, schoolName, isSuper, me } from '../state.js';
import { listEvents, deleteEvent, subscribe } from '../data.js';
import { esc, icon, refreshIcons, fmtNum, pct, fmtDate, fmtTime, todayISO, options, debounce, toast, errMsg, emptyHTML, parseDate, confirmDialog, norm } from '../ui.js';
import { MODALITIES } from '../constants.js';

export async function render(el) {
  let events = []; let admins = [];
  const f = { q: '', scope: 'mine', when: 'upcoming', school: '', cat: '' };

  el.innerHTML = `
    <header class="page-header">
      <div><p class="eyebrow">Módulo de eventos</p><h1>Eventos</h1>
        <p class="lead">Crea, consulta y administra los eventos institucionales. Cada evento tiene su propia base de asistentes.</p></div>
      <div class="page-actions"><a class="btn btn-primary" href="#/eventos/nuevo">${icon('plus')} Nuevo evento</a></div>
    </header>
    <div class="toolbar">
      <div class="field grow"><label for="q">Buscar</label><div class="search">${icon('search')}<input class="input" id="q" type="search" placeholder="Nombre, sede u organizador"></div></div>
      <div class="field"><label for="scope">Mostrar</label><select class="input" id="scope">${options({ mine: 'Eventos que administro', all: 'Todos los eventos' }, f.scope)}</select></div>
      <div class="field"><label for="when">Fecha</label><select class="input" id="when">${options({ upcoming: 'Próximos', past: 'Realizados', all: 'Todos' }, f.when)}</select></div>
      <div class="field"><label for="school">Escuela o área organizadora</label><select class="input" id="school">${options(state.schools, '', { placeholder: 'Todas' })}</select></div>
      <div class="field"><label for="cat">Categoría</label><select class="input" id="cat">${options(state.categories, '', { placeholder: 'Todas' })}</select></div>
    </div>
    <div id="list"></div>
    <div class="table-footer" id="count"></div>`;
  refreshIcons();
  const $ = (s) => el.querySelector(s);

  function draw() {
    const t = todayISO(); const q = norm(f.q);
    let rows = events.filter((e) =>
      (f.scope === 'all' || canManage(e, admins)) &&
      (f.when === 'all' || (f.when === 'upcoming' ? e.event_date >= t : e.event_date < t)) &&
      (!f.school || e.school_id === Number(f.school)) &&
      (!f.cat || e.category_id === Number(f.cat)) &&
      (!q || norm(`${e.name} ${e.venue || ''} ${e.organizer_name || ''}`).includes(q)));
    rows.sort((a, b) => {
      const ka = a.event_date + a.start_time; const kb = b.event_date + b.start_time;
      return f.when === 'past' ? kb.localeCompare(ka) : ka.localeCompare(kb);
    });

    if (!rows.length) {
      $('#list').innerHTML = events.length
        ? emptyHTML({ ic: 'search-x', title: 'Sin resultados', text: 'Ningún evento coincide con los filtros. Prueba con otros criterios o selecciona "Todos".' })
        : emptyHTML({ ic: 'calendar-plus', title: 'Aún no hay eventos', text: 'Crea el primer evento para comenzar a registrar asistentes.', action: `<a class="btn btn-primary" href="#/eventos/nuevo">${icon('plus')} Crear evento</a>` });
      $('#count').textContent = '';
      refreshIcons(); return;
    }

    $('#list').innerHTML = `<div class="event-list">${rows.map((e) => {
      const d = parseDate(e.event_date); const cat = category(e.category_id); const manage = canManage(e, admins);
      const canDelete = isSuper() || e.created_by === me();
      return `<div class="event-row">
        <div class="date-block"><div class="d">${d.getDate()}</div><div class="m">${esc(fmtDate(e.event_date, { month: 'short' }))} ${d.getFullYear()}</div></div>
        <div><h3><a href="#/eventos/${e.id}">${esc(e.name)}</a></h3>
          <div class="meta">
            <span>${icon('clock', 'icon-sm')}${fmtTime(e.start_time)}${e.end_time ? '–' + fmtTime(e.end_time) : ''}</span>
            ${e.venue ? `<span>${icon('map-pin', 'icon-sm')}${esc(e.venue)}</span>` : ''}
            <span>${icon('monitor-smartphone', 'icon-sm')}${MODALITIES[e.modality]}</span>
            ${e.school_id ? `<span>${icon('landmark', 'icon-sm')}${esc(schoolName(e.school_id))}</span>` : ''}
            ${cat ? `<span><i class="cat-dot" style="background:${esc(cat.color)}"></i>${esc(cat.name)}</span>` : ''}
            ${!e.registration_open ? `<span class="badge plain">Registro cerrado</span>` : ''}
          </div></div>
        <div class="right">
          <div class="cap"><strong>${fmtNum(e.counts.registered)}${e.has_capacity_limit ? ` / ${fmtNum(e.capacity)}` : ''}</strong>registrados
            ${e.has_capacity_limit ? `<div class="bar"><i style="width:${Math.min(100, pct(e.counts.registered, e.capacity))}%"></i></div>` : ''}</div>
          ${manage ? `<div class="dropdown">
              <button class="btn btn-sm" data-dropdown aria-label="Acciones">${icon('more-horizontal')}</button>
              <div class="dropdown-menu">
                <a href="#/eventos/${e.id}">${icon('eye')} Ver ficha</a>
                <a href="#/eventos/${e.id}/asistentes">${icon('users')} Asistentes</a>
                <a href="#/asistencia/${e.id}">${icon('clipboard-check')} Pasar asistencia</a>
                <a href="#/eventos/${e.id}/editar">${icon('pencil')} Editar</a>
                ${canDelete ? `<div class="sep"></div><button data-del="${e.id}" style="color:var(--danger)">${icon('trash-2')} Eliminar</button>` : ''}
              </div></div>` : `<a class="btn btn-sm" href="#/eventos/${e.id}">Ver</a>`}
        </div></div>`;
    }).join('')}</div>`;
    $('#count').textContent = `${rows.length} ${rows.length === 1 ? 'evento' : 'eventos'}`;
    refreshIcons();

    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const ev = events.find((x) => x.id === b.dataset.del);
      const ok = await confirmDialog({
        title: 'Eliminar evento', danger: true, confirmText: 'Eliminar definitivamente',
        message: `Se eliminará <strong>${esc(ev.name)}</strong> junto con sus <strong>${fmtNum(ev.counts.registered)}</strong> registros de asistentes. Esta acción no se puede deshacer.`,
      });
      if (!ok) return;
      try { await deleteEvent(ev.id); toast('Evento eliminado.'); await load(); } catch (e) { toast(errMsg(e), 'error'); }
    }));
  }

  async function load() { ({ events, admins } = await listEvents()); draw(); }

  $('#q').addEventListener('input', debounce((e) => { f.q = e.target.value; draw(); }, 120));
  for (const k of ['scope', 'when', 'school', 'cat']) $(`#${k}`).addEventListener('change', (e) => { f[k] = e.target.value; draw(); });

  await load();
  if (!events.some((e) => canManage(e, admins)) && events.length) { f.scope = 'all'; $('#scope').value = 'all'; draw(); }
  const unsub = subscribe('events', null, debounce(() => load().catch(() => {}), 600));
  return unsub;
}
