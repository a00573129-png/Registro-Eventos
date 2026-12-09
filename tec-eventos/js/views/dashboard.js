// Dashboard principal con indicadores, próximos eventos, gráficas y reporte general
import { state, schoolName, canManage, isSuper, category } from '../state.js';
import { listEvents, dashboardStats, subscribe } from '../data.js';
import { esc, icon, refreshIcons, fmtNum, pct, fmtDate, fmtTime, todayISO, options, debounce, toast, errMsg, emptyHTML, parseDate } from '../ui.js';
import { MODALITIES } from '../constants.js';
import { barChart, lineChart, showTable } from '../lib/charts.js';
import { exportCSV, exportXLSX, exportPDF } from '../lib/exporter.js';

const PERIODS = {
  all: 'Todo el historial', upcoming: 'Próximos eventos', past: 'Eventos realizados',
  month: 'Este mes', semester: 'Semestre actual', year: 'Este año', custom: 'Rango personalizado',
};

function periodRange(p, from, to) {
  const t = todayISO(); const d = new Date(); const y = d.getFullYear(); const m = d.getMonth();
  const iso = (dt) => dt.toISOString().slice(0, 10);
  switch (p) {
    case 'upcoming': return { from: t, to: null };
    case 'past': return { from: null, to: iso(new Date(Date.now() - 864e5)) };
    case 'month': return { from: iso(new Date(Date.UTC(y, m, 1))), to: iso(new Date(Date.UTC(y, m + 1, 0))) };
    case 'semester': return m < 6 ? { from: `${y}-01-01`, to: `${y}-06-30` } : { from: `${y}-07-01`, to: `${y}-12-31` };
    case 'year': return { from: `${y}-01-01`, to: `${y}-12-31` };
    case 'custom': return { from: from || null, to: to || null };
    default: return { from: null, to: null };
  }
}

export async function render(el) {
  const charts = [];
  let events = []; let admins = []; let stats = null;
  const f = { period: 'all', from: '', to: '', eventId: '', schoolId: '' };

  el.innerHTML = `
    <header class="page-header">
      <div><p class="eyebrow">Panel general</p><h1>Dashboard</h1>
        <p class="lead">Indicadores de ${isSuper() ? 'todos los eventos de la plataforma' : 'los eventos que administras'}. Se actualizan automáticamente.</p></div>
      <div class="page-actions">
        <div class="dropdown">
          <button class="btn" data-dropdown>${icon('download')} Reporte general</button>
          <div class="dropdown-menu">
            <div class="label">Respeta los filtros activos</div>
            <button data-exp="xlsx">${icon('file-spreadsheet')} Excel</button>
            <button data-exp="csv">${icon('file-text')} CSV</button>
            <button data-exp="pdf">${icon('file')} PDF</button>
          </div>
        </div>
        <a class="btn btn-primary" href="#/eventos/nuevo">${icon('plus')} Nuevo evento</a>
      </div>
    </header>

    <div class="toolbar" id="filters">
      <div class="field"><label for="f-period">Periodo</label><select class="input" id="f-period">${options(PERIODS, 'all')}</select></div>
      <div class="field hidden" id="f-range-from"><label for="f-from">Desde</label><input class="input" type="date" id="f-from"></div>
      <div class="field hidden" id="f-range-to"><label for="f-to">Hasta</label><input class="input" type="date" id="f-to"></div>
      <div class="field grow"><label for="f-event">Evento</label><select class="input" id="f-event"></select></div>
      <div class="field"><label for="f-school">Escuela o área organizadora</label><select class="input" id="f-school">${options(state.schools, '', { placeholder: 'Todas' })}</select></div>
    </div>

    <section class="section"><div class="kpis kpis-4" id="kpis"></div></section>

    <section class="section">
      <div class="section-head"><h2>Próximos eventos</h2><a href="#/calendario">Ver calendario</a></div>
      <div id="upcoming"></div>
    </section>

    <section class="section grid-2">
      <div><div class="section-head"><h2>Registros por evento</h2><button class="btn btn-sm btn-ghost" data-table="events">${icon('table')} Ver tabla</button></div><div class="chart-box tall"><canvas id="c-events" aria-label="Registros por evento" role="img"></canvas></div></div>
      <div><div class="section-head"><h2>Asistencia por evento</h2><button class="btn btn-sm btn-ghost" data-table="attendance">${icon('table')} Ver tabla</button></div><div class="chart-box tall"><canvas id="c-att" aria-label="Asistencia por evento" role="img"></canvas></div></div>
      <div><div class="section-head"><h2>Registros por escuela organizadora</h2><button class="btn btn-sm btn-ghost" data-table="schools">${icon('table')} Ver tabla</button></div><div class="chart-box"><canvas id="c-school" aria-label="Registros por escuela o área que organiza el evento" role="img"></canvas></div></div>
      <div><div class="section-head"><h2>Evolución de registros</h2><button class="btn btn-sm btn-ghost" data-table="days">${icon('table')} Ver tabla</button></div><div class="chart-box"><canvas id="c-days" aria-label="Registros acumulados en el tiempo" role="img"></canvas></div></div>
    </section>

    <section class="section">
      <div class="section-head"><div><h2>Procedencia de los asistentes</h2><p>Escuela, empresa u organización de donde viene cada persona (las 10 más frecuentes).</p></div>
        <button class="btn btn-sm btn-ghost" data-table="origin">${icon('table')} Ver tabla</button></div>
      <div class="chart-box"><canvas id="c-origin" aria-label="Procedencia de los asistentes" role="img"></canvas></div>
    </section>`;
  refreshIcons();

  const $ = (s) => el.querySelector(s);

  async function loadEvents() {
    ({ events, admins } = await listEvents());
    const mine = events.filter((e) => canManage(e, admins));
    $('#f-event').innerHTML = options(mine.map((e) => ({ id: e.id, name: `${e.name} · ${fmtDate(e.event_date, { day: 'numeric', month: 'short', year: 'numeric' })}` })), f.eventId, { placeholder: 'Todos los eventos' });
    renderUpcoming(mine);
  }

  function renderUpcoming(mine) {
    const t = todayISO();
    const up = mine.filter((e) => e.event_date >= t).sort((a, b) => (a.event_date + a.start_time).localeCompare(b.event_date + b.start_time)).slice(0, 5);
    if (!up.length) {
      $('#upcoming').innerHTML = emptyHTML({ ic: 'calendar-plus', title: 'No hay eventos próximos', text: 'Cuando crees un evento con fecha futura aparecerá aquí.', action: `<a class="btn btn-primary" href="#/eventos/nuevo">${icon('plus')} Crear evento</a>` });
    } else {
      $('#upcoming').innerHTML = `<div class="event-list">${up.map((e) => {
        const d = parseDate(e.event_date); const cat = category(e.category_id);
        const used = e.counts.registered;
        return `<div class="event-row">
          <div class="date-block"><div class="d">${d.getDate()}</div><div class="m">${esc(fmtDate(e.event_date, { month: 'short' }))} ${d.getFullYear()}</div></div>
          <div><h3><a href="#/eventos/${e.id}">${esc(e.name)}</a></h3>
            <div class="meta"><span>${icon('clock', 'icon-sm')}${fmtTime(e.start_time)}${e.end_time ? '–' + fmtTime(e.end_time) : ''}</span>
              ${e.venue ? `<span>${icon('map-pin', 'icon-sm')}${esc(e.venue)}</span>` : ''}
              <span>${icon('monitor-smartphone', 'icon-sm')}${MODALITIES[e.modality]}</span>
              ${cat ? `<span><i class="cat-dot" style="background:${esc(cat.color)}"></i>${esc(cat.name)}</span>` : ''}</div></div>
          <div class="right"><div class="cap"><strong>${fmtNum(used)}${e.has_capacity_limit ? ` / ${fmtNum(e.capacity)}` : ''}</strong>registrados
            ${e.has_capacity_limit ? `<div class="bar"><i style="width:${Math.min(100, pct(used, e.capacity))}%"></i></div>` : ''}</div>
            <a class="btn btn-sm" href="#/eventos/${e.id}/asistentes">Gestionar</a></div>
        </div>`;
      }).join('')}</div>`;
    }
    refreshIcons();
  }

  async function loadStats() {
    const r = periodRange(f.period, f.from, f.to);
    stats = await dashboardStats({ from: r.from, to: r.to, eventId: f.eventId || null, schoolId: f.schoolId || null });
    renderKpis(); renderCharts();
  }

  function renderKpis() {
    const s = stats;
    const rate = pct(s.past_attended, s.past_registered);
    const k = (label, value, note = '', accent = false) =>
      `<div class="kpi"><div class="kpi-label">${label}</div><div class="kpi-value ${accent ? 'accent' : ''}">${value}</div>${note ? `<div class="kpi-note">${note}</div>` : ''}</div>`;
    $('#kpis').innerHTML = [
      k('Eventos creados', fmtNum(s.events_total)),
      k('Eventos próximos', fmtNum(s.events_upcoming)),
      k('Eventos realizados', fmtNum(s.events_past)),
      k('Personas registradas', fmtNum(s.registered), 'Excluye cancelaciones', true),
      k('Asistentes confirmados', fmtNum(s.confirmed), 'Confirmados y asistentes'),
      k('Personas que asistieron', fmtNum(s.attended)),
      k('Porcentaje de asistencia', `${rate}%`, 'Eventos de hoy y anteriores', true),
      k('Pendientes de confirmar', fmtNum(s.pending), 'Estatus registrado o pendiente'),
    ].join('');
  }

  function renderCharts() {
    charts.splice(0).forEach((c) => c.destroy());
    const byEvent = [...stats.by_event].sort((a, b) => b.registered - a.registered).slice(0, 12);
    charts.push(barChart($('#c-events'), byEvent.map((e) => e.name), [{ label: 'Registrados', data: byEvent.map((e) => e.registered) }]));

    const t = todayISO();
    // Todos los eventos del filtro (los 10 más cercanos a hoy): registrados contra asistentes
    const past = [...stats.by_event]
      .sort((a, b) => Math.abs(new Date(a.date) - new Date(t)) - Math.abs(new Date(b.date) - new Date(t)))
      .slice(0, 10).sort((a, b) => a.date.localeCompare(b.date));
    charts.push(barChart($('#c-att'), past.map((e) => e.name), [
      { label: 'Registrados', data: past.map((e) => e.registered) },
      { label: 'Asistieron', data: past.map((e) => e.attended) },
    ]));

    const bySchool = state.schools.map((s) => { const x = stats.by_school.find((y) => y.school_id === s.id); return { name: s.name, total: x?.total || 0, events: x?.events || 0 }; })
      .filter((s) => s.events > 0 || (!f.schoolId && s.id !== 5));
    const noSchool = stats.by_school.find((x) => x.school_id === null)?.total || 0;
    if (noSchool) bySchool.push({ name: 'Sin escuela organizadora', total: noSchool });
    charts.push(barChart($('#c-school'), bySchool.map((s) => s.name), [{ label: 'Registros', data: bySchool.map((s) => s.total) }]));
    const origins = stats.by_origin || [];
    charts.push(barChart($('#c-origin'), origins.map((o) => o.origin), [{ label: 'Asistentes', data: origins.map((o) => o.total) }]));

    let acc = 0;
    const days = stats.by_day.map((d) => ({ day: d.day, total: d.total, acc: (acc += d.total) }));
    charts.push(lineChart($('#c-days'), days.map((d) => fmtDate(d.day, { day: 'numeric', month: 'short' })), days.map((d) => d.acc), 'Registros acumulados'));

    el.querySelectorAll('[data-table]').forEach((b) => { b.onclick = () => {
      const k = b.dataset.table;
      if (k === 'events') showTable('Registros por evento', ['Evento', 'Registrados'], byEvent.map((e) => [e.name, e.registered]));
      if (k === 'attendance') showTable('Asistencia por evento', ['Evento', 'Registrados', 'Asistieron', '% asistencia'], past.map((e) => [e.name, e.registered, e.attended, `${pct(e.attended, e.registered)}%`]));
      if (k === 'schools') showTable('Registros por escuela organizadora', ['Escuela o área', 'Eventos', 'Registros'], bySchool.map((s) => [s.name, s.events ?? 0, s.total]));
      if (k === 'origin') showTable('Procedencia de los asistentes', ['Procedencia', 'Asistentes'], origins.map((o) => [o.origin, o.total]));
      if (k === 'days') showTable('Evolución de registros', ['Fecha', 'Nuevos', 'Acumulado'], days.map((d) => [fmtDate(d.day), d.total, d.acc]));
    }; });
  }

  // ---------- Reporte general ----------
  function exportReport(kind) {
    const r = periodRange(f.period, f.from, f.to);
    const evMap = Object.fromEntries(events.map((e) => [e.id, e]));
    const rows = stats.by_event.map((x) => ({ ...x, ev: evMap[x.id] || {} }));
    const cols = [
      { label: 'Evento', get: (x) => x.name },
      { label: 'Fecha', get: (x) => x.date },
      { label: 'Escuela organizadora', get: (x) => (x.ev.school_id ? schoolName(x.ev.school_id) : '') },
      { label: 'Categoría', get: (x) => category(x.ev.category_id)?.name || '' },
      { label: 'Registrados', get: (x) => x.registered },
      { label: 'Asistieron', get: (x) => x.attended },
      { label: '% asistencia', get: (x) => (x.date <= todayISO() || x.attended > 0 ? `${pct(x.attended, x.registered)}%` : 'Evento próximo') },
    ];
    const top = [...rows].sort((a, b) => b.registered - a.registered).slice(0, 10);
    const schoolRows = state.schools.map((s) => { const x = stats.by_school.find((y) => y.school_id === s.id); return { name: s.name, events: x?.events || 0, total: x?.total || 0 }; }).filter((x) => x.events > 0);
    const schoolCols = [{ label: 'Escuela o área organizadora', get: (x) => x.name }, { label: 'Eventos', get: (x) => x.events }, { label: 'Registros', get: (x) => x.total }];
    const originRows = stats.by_origin || [];
    const originCols = [{ label: 'Procedencia', get: (x) => x.origin }, { label: 'Asistentes', get: (x) => x.total }];
    const pastRows = rows.filter((x) => x.date <= todayISO());
    const avg = pastRows.length ? Math.round(pastRows.reduce((a, x) => a + pct(x.attended, x.registered), 0) / pastRows.length) : 0;
    const periodText = `${PERIODS[f.period]}${r.from || r.to ? ` (${r.from ? fmtDate(r.from) : 'inicio'} – ${r.to ? fmtDate(r.to) : 'hoy en adelante'})` : ''}`;
    const summary = [
      ['Periodo', periodText],
      ['Escuela o área organizadora', f.schoolId ? schoolName(f.schoolId) : 'Todas'],
      ['Eventos', stats.events_total], ['Eventos realizados', stats.events_past],
      ['Total de registros', stats.registered], ['Total de asistentes', stats.attended],
      ['Asistencia promedio por evento realizado', `${avg}%`],
    ];
    const name = 'Reporte_general_eventos';
    if (kind === 'csv') exportCSV(name, cols, rows);
    if (kind === 'xlsx') exportXLSX(name, [
      { name: 'Resumen', columns: [{ label: 'Indicador', get: (x) => x[0] }, { label: 'Valor', get: (x) => x[1] }], rows: summary },
      { name: 'Eventos', columns: cols, rows },
      { name: 'Mayor participación', columns: cols, rows: top },
      { name: 'Por escuela organizadora', columns: schoolCols, rows: schoolRows },
      { name: 'Procedencia', columns: originCols, rows: originRows },
    ]);
    if (kind === 'pdf') exportPDF(name, {
      title: 'Reporte general de eventos', subtitle: periodText,
      sections: [
        { heading: 'Resumen', pairs: summary },
        { heading: 'Eventos con mayor participación', columns: cols, rows: top },
        { heading: 'Registros por escuela organizadora', columns: schoolCols, rows: schoolRows },
        { heading: 'Principales procedencias de los asistentes', columns: originCols, rows: originRows },
        { heading: 'Detalle por evento', columns: cols, rows },
      ],
    });
  }
  el.querySelectorAll('[data-exp]').forEach((b) => b.addEventListener('click', () => {
    if (!stats) return; try { exportReport(b.dataset.exp); toast('Reporte generado.'); } catch (e) { toast(errMsg(e), 'error'); }
  }));

  // ---------- Filtros ----------
  const refresh = debounce(() => loadStats().catch((e) => toast(errMsg(e), 'error')), 200);
  $('#f-period').addEventListener('change', (e) => {
    f.period = e.target.value;
    $('#f-range-from').classList.toggle('hidden', f.period !== 'custom');
    $('#f-range-to').classList.toggle('hidden', f.period !== 'custom');
    refresh();
  });
  $('#f-from').addEventListener('change', (e) => { f.from = e.target.value; refresh(); });
  $('#f-to').addEventListener('change', (e) => { f.to = e.target.value; refresh(); });
  $('#f-event').addEventListener('change', (e) => { f.eventId = e.target.value; refresh(); });
  $('#f-school').addEventListener('change', (e) => { f.schoolId = e.target.value; refresh(); });

  await Promise.all([loadEvents(), loadStats()]);

  // Actualización automática ante cambios de cualquier administrador
  const live = debounce(() => { loadEvents().catch(() => {}); loadStats().catch(() => {}); }, 800);
  const unsubs = [subscribe('registrations', null, live), subscribe('events', null, live)];
  return () => { unsubs.forEach((u) => u()); charts.forEach((c) => c.destroy()); };
}
