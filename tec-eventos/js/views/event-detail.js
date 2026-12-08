// Ficha de evento con pestañas: resumen, asistentes, alimentación, asistencia, importación e historial
import { state, canManage, isSuper, me, schoolName, category, staffName } from '../state.js';
import { getEvent, listRegistrations, canViewHealth, deleteEvent, imageUrl, subscribe, activityLog } from '../data.js';
import { esc, icon, refreshIcons, fmtDate, fmtTime, fmtNum, fmtDateTime, pct, toast, errMsg, emptyHTML, confirmDialog, debounce, loadingHTML } from '../ui.js';
import { MODALITIES, ACTIONS, ENTITIES, ROLES } from '../constants.js';
import { navigate } from '../router.js';
import { renderAttendees } from './parts/attendees.js';
import { renderImport } from './parts/import.js';
import { renderFood } from './parts/food.js';
import { renderAttendance, attendanceKpis } from './parts/attendance.js';
import { exportEventReport } from './parts/reports.js';
import { renderPublicForm } from './parts/public-form.js';

const TABS = [
  { k: 'resumen', label: 'Resumen', ic: 'file-text' },
  { k: 'asistentes', label: 'Asistentes', ic: 'users', manage: true },
  { k: 'alimentacion', label: 'Alimentación', ic: 'utensils', manage: true, food: true },
  { k: 'asistencia', label: 'Asistencia', ic: 'clipboard-check', manage: true },
  { k: 'importar', label: 'Importar', ic: 'upload', manage: true, static: true },
  { k: 'formulario', label: 'Formulario público', ic: 'link', manage: true, static: true },
  { k: 'historial', label: 'Historial', ic: 'history', manage: true, static: true },
];

export async function render(el, params) {
  const res = await getEvent(params.id);
  if (!res) { el.innerHTML = emptyHTML({ ic: 'calendar-x', title: 'Evento no encontrado', text: 'Es posible que haya sido eliminado.', action: '<a class="btn" href="#/eventos">Volver a eventos</a>' }); return; }
  const { event, admins } = res;
  const manage = canManage(event, admins);
  const canDelete = isSuper() || event.created_by === me();
  const ctx = { event, admins, regs: [], healthAllowed: false, ui: {}, reload: null };

  if (manage) {
    [ctx.regs, ctx.healthAllowed] = await Promise.all([listRegistrations(event.id), canViewHealth(event.id)]);
  }
  const tabs = TABS.filter((t) => (!t.manage || manage) && (!t.food || event.food_enabled));
  let tab = tabs.find((t) => t.k === params.tab) ? params.tab : 'resumen';
  let part = null;

  el.innerHTML = `
    <header class="page-header">
      <div><p class="eyebrow"><a href="#/eventos" style="text-decoration:none">Eventos</a> / ${esc(fmtDate(event.event_date))}</p>
        <h1>${esc(event.name)}</h1>
        <div class="meta" style="margin-top:10px;font-size:1rem">
          <span>${icon('clock', 'icon-sm')}${fmtTime(event.start_time)}${event.end_time ? ' – ' + fmtTime(event.end_time) : ''}</span>
          ${event.venue ? `<span>${icon('map-pin', 'icon-sm')}${esc(event.venue)}</span>` : ''}
          <span>${icon('monitor-smartphone', 'icon-sm')}${MODALITIES[event.modality]}</span>
          ${event.school_id ? `<span>${icon('landmark', 'icon-sm')}${esc(schoolName(event.school_id))}</span>` : ''}
        </div></div>
      ${manage ? `<div class="page-actions">
        <div class="dropdown"><button class="btn" data-dropdown>${icon('file-bar-chart')} Reportes</button>
          <div class="dropdown-menu"><div class="label">Reporte completo del evento</div>
            <button data-rep="xlsx">${icon('file-spreadsheet')} Excel</button><button data-rep="pdf">${icon('file')} PDF</button><button data-rep="csv">${icon('file-text')} CSV de asistentes</button>
            ${ctx.healthAllowed && event.food_enabled ? `<div class="sep"></div><label class="check" style="padding:6px 16px;font-size:.9rem"><input type="checkbox" id="rep-sens"> Incluir alergias y restricciones</label>` : ''}
          </div></div>
        <a class="btn" href="#/eventos/${event.id}/editar">${icon('pencil')} Editar</a>
        ${canDelete ? `<button class="btn btn-danger" id="del">${icon('trash-2')} Eliminar</button>` : ''}
      </div>` : ''}
    </header>
    ${!manage ? `<div class="notice">${icon('info')}<div>Puedes consultar la información general de este evento. La gestión de asistentes está reservada a sus administradores.</div></div>` : ''}
    <nav class="tabs" aria-label="Secciones del evento">${tabs.map((t) => `<a href="#/eventos/${event.id}/${t.k}" data-tab="${t.k}" class="${t.k === tab ? 'active' : ''}">${icon(t.ic, 'icon-sm')}${t.label}${t.k === 'asistentes' ? ` <span class="muted" id="tab-count">(${fmtNum(ctx.regs.length)})</span>` : ''}</a>`).join('')}</nav>
    <div id="tab-body"></div>`;
  refreshIcons();
  const body = el.querySelector('#tab-body');
  // Cambiar de pestaña sin recargar el evento completo
  el.querySelectorAll('[data-tab]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    tab = a.dataset.tab;
    window.history.replaceState((null, '', `#/eventos/${event.id}/${tab}`);
    show();
  }));

  function show() {
    el.querySelectorAll('[data-tab]').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
    part = null;
    if (tab === 'resumen') summary(body);
    if (tab === 'asistentes') part = renderAttendees(body, ctx);
    if (tab === 'alimentacion') renderFood(body, ctx);
    if (tab === 'asistencia') part = renderAttendance(body, ctx);
    if (tab === 'importar') renderImport(body, ctx);
    if (tab === 'formulario') renderPublicForm(body, ctx);
    if (tab === 'historial') renderHistory(body);
    refreshIcons();
  }

  ctx.reload = async () => {
    ctx.regs = await listRegistrations(event.id);
    const c = el.querySelector('#tab-count'); if (c) c.textContent = `(${fmtNum(ctx.regs.length)})`;
    const t = TABS.find((x) => x.k === tab);
    if (t.static) return;
    if (part?.redraw) part.redraw(); else show();
  };
  ctx.onLocalChange = () => {};

  function summary(box) {
    const k = attendanceKpis(ctx.regs);
    const reg = manage ? k.registered : event.counts.registered;
    const cat = category(event.category_id);
    const rows = [
      ['Descripción', event.description], ['Categoría', cat?.name], ['Organizador responsable', event.organizer_name],
      ['Escuela organizadora', event.school_id ? schoolName(event.school_id) : null], ['Creado por', staffName(event.created_by)],
      ['Fecha', fmtDate(event.event_date)], ['Horario', `${fmtTime(event.start_time)}${event.end_time ? ' – ' + fmtTime(event.end_time) : ''}`],
      ['Lugar o sede', event.venue], ['Dirección', event.address], ['Modalidad', MODALITIES[event.modality]],
      ['Enlace virtual', event.virtual_url ? `<a href="${esc(event.virtual_url)}" target="_blank" rel="noopener">${esc(event.virtual_url)}</a>` : null, true],
      ['Capacidad', event.has_capacity_limit ? `${fmtNum(event.capacity)} personas` : 'Sin límite'],
      ['Requerimientos especiales', event.special_requirements], ['Materiales necesarios', event.materials],
      ['Indicaciones para asistentes', event.attendee_instructions], ['Fecha límite de registro', event.registration_deadline ? fmtDate(event.registration_deadline) : null],
      ['Contacto', event.contact_info],
      ...(manage ? [['Observaciones internas', event.internal_notes]] : []),
    ].filter((r) => r[1]);
    const cfg = [
      ['Registros', event.registration_open ? 'Habilitados' : 'Deshabilitados'], ['Registro manual', event.allow_manual ? 'Permitido' : 'No permitido'],
      ['Importación de archivos', event.allow_import ? 'Permitida' : 'No permitida'], ['Confirmación de asistencia', event.requires_confirmation ? 'Requerida' : 'No requerida'],
      ['Sección de alimentos', event.food_enabled ? 'Habilitada' : 'No habilitada'],
    ];
    const responsible = [event.created_by, ...admins.map((a) => a.user_id)];
    box.innerHTML = `
      <div class="detail-hero">
        <div>
          <dl class="dl">${rows.map(([l, v, raw]) => `<dt>${esc(l)}</dt><dd>${raw ? v : esc(v)}</dd>`).join('')}</dl>
          <h3 style="margin:32px 0 12px;font-size:1.25rem">Configuración de registro</h3>
          <dl class="dl">${cfg.map(([l, v]) => `<dt>${esc(l)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
        </div>
        <aside>
          ${event.image_path ? `<img src="${esc(imageUrl(event.image_path))}" alt="Imagen del evento" style="margin-bottom:24px">` : ''}
          <div class="kpis" style="grid-template-columns:1fr 1fr">
            <div class="kpi"><div class="kpi-label">Registrados</div><div class="kpi-value accent">${fmtNum(reg)}</div></div>
            <div class="kpi"><div class="kpi-label">Disponibles</div><div class="kpi-value">${event.has_capacity_limit ? fmtNum(Math.max(0, event.capacity - reg)) : '—'}</div></div>
            ${manage ? `<div class="kpi"><div class="kpi-label">Asistieron</div><div class="kpi-value">${fmtNum(k.attended)}</div></div>
            <div class="kpi"><div class="kpi-label">Asistencia</div><div class="kpi-value">${k.rate}%</div></div>` : ''}
          </div>
          ${event.has_capacity_limit ? `<div class="bar" style="height:6px;margin-top:16px"><i style="width:${Math.min(100, pct(reg, event.capacity))}%"></i></div><p class="hint" style="margin-top:6px">${pct(reg, event.capacity)}% de la capacidad</p>` : ''}
          <h3 style="margin:28px 0 8px;font-size:1.125rem">Administradores del evento</h3>
          <ul style="list-style:none;padding:0;margin:0">${responsible.filter(Boolean).map((id, i) => {
            const s = state.staff.find((x) => x.id === id);
            return `<li style="padding:10px 0;border-bottom:1px solid var(--line)"><strong>${esc(s?.full_name || s?.email || '—')}</strong><div class="cell-sub">${i === 0 ? 'Creador del evento' : esc(ROLES[s?.role] || '')}</div></li>`;
          }).join('')}</ul>
          ${manage ? `<div style="display:flex;flex-direction:column;gap:8px;margin-top:24px">
            <a class="btn btn-primary" href="#/eventos/${event.id}/asistentes">${icon('users')} Gestionar asistentes</a>
            <a class="btn" href="#/asistencia/${event.id}">${icon('clipboard-check')} Pasar asistencia</a></div>` : ''}
        </aside>
      </div>`;
  }

  async function renderHistory(box, page = 0) {
    box.innerHTML = loadingHTML();
    try {
      const { rows, count } = await activityLog({ eventId: event.id, page, size: 50 });
      if (!rows.length) { box.innerHTML = emptyHTML({ ic: 'history', title: 'Sin actividad registrada' }); refreshIcons(); return; }
      const pages = Math.ceil(count / 50);
      box.innerHTML = `<div class="table-wrap"><table class="table"><thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Elemento</th><th>Detalle</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td class="nowrap">${fmtDateTime(r.occurred_at)}</td><td>${esc(r.actor_email || 'Sistema')}</td><td>${esc(ACTIONS[r.action] || r.action)}</td>
          <td>${esc(ENTITIES[r.entity] || r.entity)}</td><td>${esc(r.summary || '')}${r.changes ? `<div class="cell-sub">Campos: ${esc(Object.keys(r.changes).join(', '))}</div>` : ''}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="table-footer"><span>${fmtNum(count)} movimientos</span>${pages > 1 ? `<span style="display:flex;gap:8px;align-items:center">
        <button class="btn btn-sm" data-p="${page - 1}" ${page === 0 ? 'disabled' : ''}>Anterior</button> Página ${page + 1} de ${pages}
        <button class="btn btn-sm" data-p="${page + 1}" ${page >= pages - 1 ? 'disabled' : ''}>Siguiente</button></span>` : ''}</div>`;
      box.querySelectorAll('[data-p]').forEach((b) => b.onclick = () => renderHistory(box, Number(b.dataset.p)));
    } catch (e) { box.innerHTML = `<div class="notice danger">${esc(errMsg(e))}</div>`; }
  }

  el.querySelectorAll('[data-rep]').forEach((b) => b.addEventListener('click', () => {
    if (!ctx.regs.length) { toast('El evento aún no tiene registros.', 'warn'); return; }
    try { exportEventReport(b.dataset.rep, event, ctx.regs, { sensitive: !!el.querySelector('#rep-sens')?.checked }); toast('Reporte generado.'); }
    catch (e) { toast(errMsg(e), 'error'); }
  }));
  el.querySelector('#del')?.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Eliminar evento', danger: true, confirmText: 'Eliminar definitivamente',
      message: `Se eliminará <strong>${esc(event.name)}</strong> y sus <strong>${fmtNum(ctx.regs.length || event.counts.registered)}</strong> registros. Esta acción no se puede deshacer.` });
    if (!ok) return;
    try { await deleteEvent(event.id); toast('Evento eliminado.'); navigate('/eventos'); } catch (e) { toast(errMsg(e), 'error'); }
  });

  show();

  // Sincronización en tiempo real con otros administradores
  if (manage) {
    const unsub = subscribe('registrations', `event_id=eq.${event.id}`, debounce(() => ctx.reload().catch(() => {}), 700));
    return unsub;
  }
  return null;
}
