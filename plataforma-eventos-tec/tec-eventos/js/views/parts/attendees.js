// Tabla de administración de asistentes de un evento
import { state, schoolName, schoolCode, attendeeSchools } from '../../state.js';
import { setStatus, deleteRegistrations, registrationHistory } from '../../data.js';
import { esc, icon, refreshIcons, options, debounce, toast, errMsg, statusBadge, fmtDateTime, fullName,
  confirmDialog, emptyHTML, modal, loadingHTML, norm, fmtNum } from '../../ui.js';
import { GUEST_TYPES, STATUS, DIETS, ACTIONS, ENTITIES, SOURCES } from '../../constants.js';
import { openAttendeeForm } from './attendee-form.js';
import { exportAttendees } from './reports.js';

const PAGE = 50;
const FIELD_LABELS = {
  first_name: 'Nombre', last_name: 'Apellidos', email: 'Correo', phone: 'Teléfono', institutional_id: 'Matrícula',
  school_id: 'Escuela', program: 'Carrera', organization: 'Organización', position: 'Cargo', guest_type: 'Tipo de invitado',
  status: 'Estatus', requires_food: 'Requiere alimentos', diet_type: 'Alimentación', diet_other: 'Alimentación (otra)',
  custom_answers: 'Campos personalizados', checked_in_at: 'Hora de llegada',
};

function fmtChange(key, v) {
  if (v === null || v === undefined || v === '') return '—';
  if (key === 'status') return STATUS[v] || v;
  if (key === 'guest_type') return GUEST_TYPES[v] || v;
  if (key === 'diet_type') return DIETS[v] || v;
  if (key === 'school_id') return schoolName(v);
  if (key === 'checked_in_at') return fmtDateTime(v);
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export async function showHistory(reg) {
  const m = modal({ title: 'Historial de modificaciones', subtitle: fullName(reg.person), size: 'lg', body: loadingHTML() });
  try {
    const rows = await registrationHistory(reg);
    const body = m.$('.modal-body');
    if (!rows.length) { body.innerHTML = '<p class="muted">Sin movimientos registrados.</p>'; return; }
    body.innerHTML = `<div class="table-wrap"><table class="table"><thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Detalle</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td class="nowrap">${fmtDateTime(r.occurred_at)}</td><td>${esc(r.actor_email || 'Sistema')}</td>
        <td>${esc(ACTIONS[r.action] || r.action)} · ${esc(ENTITIES[r.entity] || r.entity)}</td>
        <td>${r.changes ? Object.entries(r.changes).map(([k, c]) => `<div><strong>${esc(FIELD_LABELS[k] || k)}:</strong> ${esc(fmtChange(k, c.antes))} → ${esc(fmtChange(k, c.despues))}</div>`).join('') : esc(r.summary || '')}</td></tr>`).join('')}
    </tbody></table></div>`;
  } catch (e) { m.$('.modal-body').innerHTML = `<div class="notice danger">${esc(errMsg(e))}</div>`; }
}

export function showQR(reg, event) {
  if (!window.qrcode) { toast('La librería de códigos QR no está disponible.', 'warn'); return; }
  const url = `${location.origin}${location.pathname.replace(/[^/]*$/, '')}pase.html?t=${reg.qr_token}`;
  const qr = window.qrcode(0, 'M'); qr.addData(url); qr.make();
  const svg = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  const m = modal({
    title: 'Código QR de acceso', subtitle: fullName(reg.person),
    body: `<div style="max-width:260px;margin:0 auto">${svg}</div>
      <p class="muted" style="text-align:center;margin-top:16px">${esc(event.name)}</p>
      <p style="text-align:center"><a href="${esc(url)}" target="_blank" rel="noopener">Abrir pase digital</a></p>
      <div class="notice">${icon('info')}<div>Este código identifica de forma única el registro. En la sección <strong>Asistencia</strong> puede leerse con un escáner o capturarse el código para marcar la llegada.</div></div>`,
    footer: `<button class="btn" data-close>Cerrar</button><button class="btn btn-primary" data-dl>${icon('download')} Descargar SVG</button>`,
  });
  m.$('[data-dl]').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    a.download = `QR_${fullName(reg.person).replace(/\s+/g, '_')}.svg`; a.click();
  });
}

// ctx: { event, regs, healthAllowed, reload, ui }
export function renderAttendees(box, ctx) {
  const { event, healthAllowed } = ctx;
  const ui = ctx.ui.att ||= { q: '', school: '', type: '', status: '', sort: 'last', page: 0, selected: new Set() };
  const canAdd = event.registration_open && event.allow_manual;
  // Hasta 3 campos personalizados se muestran como columnas (todos se exportan)
  const customCols = (event.form_config?.custom || []).slice(0, 3);

  box.innerHTML = `
    ${!event.registration_open ? `<div class="notice warn">${icon('lock')}<div>Los registros de este evento están deshabilitados. Puedes editar a los asistentes existentes; para agregar nuevos, habilita el registro en la configuración del evento.</div></div>` : ''}
    <div class="section-head" style="margin-bottom:16px">
      <p>Busca, filtra y edita a las personas registradas. Los cambios se sincronizan con los demás administradores.</p>
      <div class="page-actions">
        <div class="dropdown"><button class="btn" data-dropdown>${icon('download')} Exportar</button>
          <div class="dropdown-menu"><div class="label">Resultados filtrados</div>
            <button data-exp="xlsx">${icon('file-spreadsheet')} Excel</button><button data-exp="csv">${icon('file-text')} CSV</button><button data-exp="pdf">${icon('file')} PDF</button>
            ${healthAllowed && event.food_enabled ? `<div class="sep"></div><label class="check" style="padding:6px 16px;font-size:.9rem"><input type="checkbox" id="exp-sens"> Incluir alergias y restricciones</label>` : ''}
          </div></div>
        ${canAdd ? `<button class="btn btn-primary" id="add">${icon('user-plus')} Agregar asistente</button>` : ''}
      </div>
    </div>
    <div class="toolbar">
      <div class="field grow"><label for="aq">Buscar por nombre, procedencia, puesto o correo</label><div class="search">${icon('search')}<input class="input" id="aq" type="search" value="${esc(ui.q)}" placeholder="Escribe para buscar"></div></div>
      <div class="field"><label for="af-school">Escuela</label><select class="input" id="af-school">${options(attendeeSchools(), ui.school, { placeholder: 'Todas' })}</select></div>
      <div class="field"><label for="af-type">Tipo de invitado</label><select class="input" id="af-type">${options(GUEST_TYPES, ui.type, { placeholder: 'Todos' })}</select></div>
      <div class="field"><label for="af-status">Estatus</label><select class="input" id="af-status">${options(STATUS, ui.status, { placeholder: 'Todos' })}</select></div>
      <div class="field"><label for="af-sort">Ordenar</label><select class="input" id="af-sort">${options({ last: 'Apellidos (A–Z)', last_desc: 'Apellidos (Z–A)', first: 'Nombre (A–Z)', recent: 'Registro más reciente', oldest: 'Registro más antiguo' }, ui.sort)}</select></div>
    </div>
    <div id="bulk"></div>
    <div id="table"></div>`;
  refreshIcons();
  const $ = (s) => box.querySelector(s);

  const filtered = () => {
    const q = norm(ui.q);
    const rows = ctx.regs.filter((r) =>
      (!q || norm(`${r.person?.first_name} ${r.person?.last_name} ${r.person?.email || ''} ${r.person?.organization || ''} ${r.person?.position || ''}`).includes(q)) &&
      (!ui.school || r.person?.school_id === Number(ui.school)) &&
      (!ui.type || r.guest_type === ui.type) &&
      (!ui.status || r.status === ui.status));
    const cmp = (a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' });
    const key = { last: (r) => `${r.person?.last_name} ${r.person?.first_name}`, first: (r) => `${r.person?.first_name} ${r.person?.last_name}` };
    if (ui.sort === 'last') rows.sort((a, b) => cmp(key.last(a), key.last(b)));
    if (ui.sort === 'last_desc') rows.sort((a, b) => cmp(key.last(b), key.last(a)));
    if (ui.sort === 'first') rows.sort((a, b) => cmp(key.first(a), key.first(b)));
    if (ui.sort === 'recent') rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (ui.sort === 'oldest') rows.sort((a, b) => a.created_at.localeCompare(b.created_at));
    return rows;
  };

  function drawBulk() {
    const n = ui.selected.size;
    if (!n) { $('#bulk').innerHTML = ''; return; }
    $('#bulk').innerHTML = `<div class="bulk-bar"><strong>${n} seleccionado${n > 1 ? 's' : ''}</strong>
      <select class="input input-sm" id="bulk-status" style="width:auto">${options(STATUS, '', { placeholder: 'Cambiar estatus a…' })}</select>
      <button class="btn btn-sm" id="bulk-apply">Aplicar</button>
      <button class="btn btn-sm" id="bulk-exp">${icon('download', 'icon-sm')} Exportar selección</button>
      <button class="btn btn-sm btn-danger" id="bulk-del">${icon('trash-2', 'icon-sm')} Eliminar</button>
      <button class="btn btn-sm btn-ghost" id="bulk-clear">Quitar selección</button></div>`;
    refreshIcons();
    $('#bulk-apply').onclick = async () => {
      const st = $('#bulk-status').value; if (!st) { toast('Elige un estatus.', 'warn'); return; }
      try { await setStatus([...ui.selected], st); toast(`Estatus actualizado a "${STATUS[st]}".`); ui.selected.clear(); await ctx.reload(); } catch (e) { toast(errMsg(e), 'error'); }
    };
    $('#bulk-exp').onclick = () => {
      const rows = ctx.regs.filter((r) => ui.selected.has(r.id));
      exportAttendees('xlsx', event, rows, { sensitive: !!box.querySelector('#exp-sens')?.checked });
    };
    $('#bulk-del').onclick = async () => {
      if (!await confirmDialog({ title: 'Eliminar registros', danger: true, confirmText: 'Eliminar', message: `Se eliminarán <strong>${n}</strong> registros de este evento. Los datos de las personas se conservan para otros eventos. Esta acción no se puede deshacer.` })) return;
      try { await deleteRegistrations([...ui.selected]); toast('Registros eliminados.'); ui.selected.clear(); await ctx.reload(); } catch (e) { toast(errMsg(e), 'error'); }
    };
    $('#bulk-clear').onclick = () => { ui.selected.clear(); drawTable(); };
  }

  function drawTable() {
    const rows = filtered();
    const pages = Math.max(1, Math.ceil(rows.length / PAGE));
    ui.page = Math.min(ui.page, pages - 1);
    const pageRows = rows.slice(ui.page * PAGE, ui.page * PAGE + PAGE);
    // La selección solo conserva registros existentes
    for (const id of [...ui.selected]) if (!ctx.regs.some((r) => r.id === id)) ui.selected.delete(id);

    if (!ctx.regs.length) {
      $('#table').innerHTML = emptyHTML({ ic: 'users', title: 'Aún no hay asistentes', text: 'Agrega personas una por una o importa un archivo CSV o Excel con la lista completa.',
        action: `${canAdd ? `<button class="btn btn-primary" data-empty-add>${icon('user-plus')} Agregar asistente</button> ` : ''}${event.allow_import && event.registration_open ? `<a class="btn" href="#/eventos/${event.id}/importar">${icon('upload')} Importar archivo</a>` : ''}` });
      refreshIcons(); box.querySelector('[data-empty-add]')?.addEventListener('click', add); drawBulk(); return;
    }
    if (!rows.length) {
      $('#table').innerHTML = emptyHTML({ ic: 'search-x', title: 'Sin coincidencias', text: 'No hay asistentes que coincidan con la búsqueda o los filtros.' });
      refreshIcons(); drawBulk(); return;
    }
    const allOnPage = pageRows.every((r) => ui.selected.has(r.id));
    $('#table').innerHTML = `
      <div class="table-wrap"><table class="table">
        <thead><tr>
          <th class="col-check"><input type="checkbox" id="sel-all" ${allOnPage ? 'checked' : ''} aria-label="Seleccionar página"></th>
          <th>Asistente</th><th>Procedencia</th><th>Tipo</th>${customCols.map((c) => `<th>${esc(c.label)}</th>`).join('')}<th>Estatus</th>
          ${event.food_enabled ? '<th>Alimentación</th>' : ''}
          <th>Registro</th><th class="actions"><span class="sr-only">Acciones</span></th></tr></thead>
        <tbody>${pageRows.map((r) => `
          <tr class="${ui.selected.has(r.id) ? 'selected' : ''}">
            <td><input type="checkbox" data-sel="${r.id}" ${ui.selected.has(r.id) ? 'checked' : ''} aria-label="Seleccionar ${esc(fullName(r.person))}"></td>
            <td><div class="cell-main">${esc(r.person?.last_name)}, ${esc(r.person?.first_name)}</div><div class="cell-sub">${esc([r.person?.position, r.person?.email].filter(Boolean).join(' · '))}</div></td>
            <td><div>${esc(r.person?.organization || (r.person?.school_id ? schoolName(r.person.school_id) : '—'))}</div>${r.person?.school_id ? `<div class="cell-sub">${esc(schoolCode(r.person.school_id))}</div>` : ''}</td>
            <td>${esc(GUEST_TYPES[r.guest_type])}</td>
            ${customCols.map((c) => { const v = r.custom_answers?.[c.key]; return `<td>${esc(v === true ? 'Sí' : v === false ? 'No' : v ?? '—')}</td>`; }).join('')}
            <td><select class="input input-sm" data-status="${r.id}" aria-label="Estatus" style="min-width:150px">${options(STATUS, r.status)}</select></td>
            ${event.food_enabled ? `<td>${r.requires_food ? esc(DIETS[r.diet_type] || 'Sí') : '<span class="muted">No requiere</span>'}
              ${healthAllowed && (r.health?.has_allergies || r.health?.has_restrictions) ? `<div class="cell-sub" style="color:var(--danger)">${icon('alert-triangle', 'icon-sm')} ${r.health.has_allergies ? 'Alergias' : ''}${r.health.has_allergies && r.health.has_restrictions ? ' y ' : ''}${r.health.has_restrictions ? 'restricciones' : ''}</div>` : ''}</td>` : ''}
            <td class="nowrap"><div>${fmtDateTime(r.created_at)}</div><div class="cell-sub">${esc(SOURCES[r.source] || r.source)}</div></td>
            <td class="actions"><div class="dropdown"><button class="btn btn-sm btn-ghost" data-dropdown aria-label="Acciones">${icon('more-horizontal')}</button>
              <div class="dropdown-menu">
                <button data-edit="${r.id}">${icon('pencil')} Editar</button>
                <button data-hist="${r.id}">${icon('history')} Historial</button>
                <button data-qr="${r.id}">${icon('qr-code')} Código QR</button>
                <div class="sep"></div><button data-del="${r.id}" style="color:var(--danger)">${icon('trash-2')} Eliminar</button>
              </div></div></td>
          </tr>`).join('')}</tbody></table></div>
      <div class="table-footer">
        <span>${fmtNum(rows.length)} de ${fmtNum(ctx.regs.length)} registros</span>
        ${pages > 1 ? `<span style="display:flex;gap:8px;align-items:center">
          <button class="btn btn-sm" id="prev" ${ui.page === 0 ? 'disabled' : ''}>${icon('chevron-left', 'icon-sm')} Anterior</button>
          Página ${ui.page + 1} de ${pages}
          <button class="btn btn-sm" id="next" ${ui.page >= pages - 1 ? 'disabled' : ''}>Siguiente ${icon('chevron-right', 'icon-sm')}</button></span>` : ''}
      </div>`;
    refreshIcons();
    const byId = (id) => ctx.regs.find((r) => r.id === id);
    $('#sel-all').onchange = (e) => { pageRows.forEach((r) => (e.target.checked ? ui.selected.add(r.id) : ui.selected.delete(r.id))); drawTable(); };
    box.querySelectorAll('[data-sel]').forEach((cb) => cb.onchange = () => { cb.checked ? ui.selected.add(cb.dataset.sel) : ui.selected.delete(cb.dataset.sel); cb.closest('tr').classList.toggle('selected', cb.checked); drawBulk(); });
    box.querySelectorAll('[data-status]').forEach((s) => s.onchange = async () => {
      try { await setStatus([s.dataset.status], s.value); byId(s.dataset.status).status = s.value; toast(`Estatus: ${STATUS[s.value]}.`); ctx.onLocalChange?.(); }
      catch (e) { toast(errMsg(e), 'error'); s.value = byId(s.dataset.status).status; }
    });
    box.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => openAttendeeForm({ event, reg: byId(b.dataset.edit), healthAllowed, onSaved: ctx.reload, regs: ctx.regs }));
    box.querySelectorAll('[data-hist]').forEach((b) => b.onclick = () => showHistory(byId(b.dataset.hist)));
    box.querySelectorAll('[data-qr]').forEach((b) => b.onclick = () => showQR(byId(b.dataset.qr), event));
    box.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      const r = byId(b.dataset.del);
      if (!await confirmDialog({ title: 'Eliminar registro', danger: true, confirmText: 'Eliminar', message: `¿Eliminar a <strong>${esc(fullName(r.person))}</strong> de este evento? Sus datos se conservan para otros eventos.` })) return;
      try { await deleteRegistrations([r.id]); toast('Registro eliminado.'); await ctx.reload(); } catch (e) { toast(errMsg(e), 'error'); }
    });
    $('#prev')?.addEventListener('click', () => { ui.page--; drawTable(); });
    $('#next')?.addEventListener('click', () => { ui.page++; drawTable(); });
    drawBulk();
  }

  function add() { openAttendeeForm({ event, healthAllowed, onSaved: ctx.reload, regs: ctx.regs }); }
  $('#add')?.addEventListener('click', add);
  $('#aq').addEventListener('input', debounce((e) => { ui.q = e.target.value; ui.page = 0; drawTable(); }, 100));
  for (const [id, k] of [['af-school', 'school'], ['af-type', 'type'], ['af-status', 'status'], ['af-sort', 'sort']]) {
    $(`#${id}`).addEventListener('change', (e) => { ui[k] = e.target.value; ui.page = 0; drawTable(); });
  }
  box.querySelectorAll('[data-exp]').forEach((b) => b.addEventListener('click', () => {
    const rows = filtered();
    if (!rows.length) { toast('No hay registros para exportar.', 'warn'); return; }
    try { exportAttendees(b.dataset.exp, event, rows, { sensitive: !!box.querySelector('#exp-sens')?.checked }); toast('Archivo generado.'); } catch (e) { toast(errMsg(e), 'error'); }
  }));
  drawTable();
  return { redraw: drawTable };
}
