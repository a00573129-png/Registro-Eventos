// Administración de usuarios (solo superadministrador) e historial de actividad
import { state, loadCatalogs, schoolName, me } from '../state.js';
import { adminAction, updateProfile, listEvents, assignmentsForUser, setUserAssignments, activityLog } from '../data.js';
import { esc, icon, refreshIcons, options, modal, toast, errMsg, setBusy, confirmDialog, fmtDateTime, fmtDate, fmtNum, isValidEmail, emptyHTML, loadingHTML, debounce, norm } from '../ui.js';
import { ROLES, ACTIONS, ENTITIES } from '../constants.js';

const ROLE_HELP = {
  superadmin: 'Acceso total: todos los eventos, administradores, permisos e historial.',
  admin: 'Crea eventos y gestiona los que creó o le fueron asignados.',
  director: 'Crea y administra sus propios eventos y los que se le asignen.',
};

export async function render(el) {
  let tab = 'users';
  const f = { q: '', role: '', status: '' };

  el.innerHTML = `
    <header class="page-header">
      <div><p class="eyebrow">Seguridad y accesos</p><h1>Administradores</h1>
        <p class="lead">Invita a nuevos administradores, asigna roles, escuelas y eventos, y consulta el historial de actividad.</p></div>
      <div class="page-actions"><button class="btn btn-primary" id="invite">${icon('user-plus')} Invitar administrador</button></div>
    </header>
    <nav class="tabs"><button data-t="users" class="active">${icon('users', 'icon-sm')} Cuentas</button><button data-t="log">${icon('history', 'icon-sm')} Historial de actividad</button></nav>
    <div id="body"></div>`;
  refreshIcons();
  const body = el.querySelector('#body');

  // ---------------------------------------------------------- Cuentas
  async function users() {
    await loadCatalogs();
    body.innerHTML = `
      <div class="toolbar">
        <div class="field grow"><label for="uq">Buscar</label><div class="search">${icon('search')}<input class="input" id="uq" type="search" value="${esc(f.q)}" placeholder="Nombre o correo"></div></div>
        <div class="field"><label for="ur">Rol</label><select class="input" id="ur">${options(ROLES, f.role, { placeholder: 'Todos' })}</select></div>
        <div class="field"><label for="us">Estado</label><select class="input" id="us">${options({ active: 'Activas', inactive: 'Desactivadas' }, f.status, { placeholder: 'Todas' })}</select></div>
      </div><div id="ut"></div>`;
    refreshIcons();
    const draw = () => {
      const q = norm(f.q);
      const rows = state.staff.filter((s) => (!q || norm(`${s.full_name} ${s.email}`).includes(q)) && (!f.role || s.role === f.role)
        && (!f.status || (f.status === 'active' ? s.active : !s.active)));
      if (!rows.length) { body.querySelector('#ut').innerHTML = emptyHTML({ ic: 'user-search', title: 'Sin resultados' }); refreshIcons(); return; }
      body.querySelector('#ut').innerHTML = `<div class="table-wrap"><table class="table"><thead><tr><th>Administrador</th><th>Rol</th><th>Escuela</th><th>Estado</th><th>Alta</th><th class="actions"></th></tr></thead><tbody>
        ${rows.map((s) => `<tr>
          <td><div class="cell-main">${esc(s.full_name || 'Sin nombre')}${s.id === me() ? ' <span class="muted">(tú)</span>' : ''}</div><div class="cell-sub">${esc(s.email)}</div></td>
          <td>${esc(ROLES[s.role])}</td><td>${esc(s.school_id ? schoolName(s.school_id) : '—')}</td>
          <td>${s.active ? '<span class="badge st-asistio">Activa</span>' : '<span class="badge st-cancelo">Desactivada</span>'}</td>
          <td class="nowrap">${fmtDate(s.created_at, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
          <td class="actions"><div class="dropdown"><button class="btn btn-sm btn-ghost" data-dropdown aria-label="Acciones">${icon('more-horizontal')}</button>
            <div class="dropdown-menu">
              <button data-edit="${s.id}">${icon('pencil')} Editar rol y escuela</button>
              <button data-assign="${s.id}">${icon('calendar-check')} Asignar eventos</button>
              <button data-resend="${s.id}">${icon('mail')} Enviar enlace de acceso</button>
              ${s.id !== me() ? `<div class="sep"></div>${s.active
                ? `<button data-active="${s.id}" data-v="0" style="color:var(--danger)">${icon('user-x')} Desactivar cuenta</button>`
                : `<button data-active="${s.id}" data-v="1">${icon('user-check')} Activar cuenta</button>`}` : ''}
            </div></div></td></tr>`).join('')}
      </tbody></table></div><div class="table-footer"><span>${rows.length} cuentas</span></div>`;
      refreshIcons();
      const byId = (id) => state.staff.find((s) => s.id === id);
      body.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => editUser(byId(b.dataset.edit)));
      body.querySelectorAll('[data-assign]').forEach((b) => b.onclick = () => assignEvents(byId(b.dataset.assign)));
      body.querySelectorAll('[data-resend]').forEach((b) => b.onclick = async () => {
        const s = byId(b.dataset.resend);
        if (!await confirmDialog({ title: 'Enviar enlace de acceso', message: `Se enviará a <strong>${esc(s.email)}</strong> un enlace seguro para crear o restablecer su contraseña.`, confirmText: 'Enviar' })) return;
        try { await adminAction('resend', { user_id: s.id }); toast('Enlace enviado.'); } catch (e) { toast(errMsg(e), 'error'); }
      });
      body.querySelectorAll('[data-active]').forEach((b) => b.onclick = async () => {
        const s = byId(b.dataset.active); const activate = b.dataset.v === '1';
        if (!await confirmDialog({ title: activate ? 'Activar cuenta' : 'Desactivar cuenta', danger: !activate, confirmText: activate ? 'Activar' : 'Desactivar',
          message: activate ? `${esc(s.email)} podrá volver a iniciar sesión.` : `${esc(s.email)} no podrá iniciar sesión ni consultar información. Sus eventos y registros se conservan.` })) return;
        try { await adminAction('set_active', { user_id: s.id, active: activate }); toast(activate ? 'Cuenta activada.' : 'Cuenta desactivada.'); await users(); } catch (e) { toast(errMsg(e), 'error'); }
      });
    };
    body.querySelector('#uq').addEventListener('input', debounce((e) => { f.q = e.target.value; draw(); }, 100));
    body.querySelector('#ur').onchange = (e) => { f.role = e.target.value; draw(); };
    body.querySelector('#us').onchange = (e) => { f.status = e.target.value; draw(); };
    draw();
  }

  const roleRadios = (sel) => Object.entries(ROLES).map(([k, l]) => `<label class="check"><input type="radio" name="role" value="${k}" ${k === sel ? 'checked' : ''}><span><strong>${esc(l)}</strong><small>${esc(ROLE_HELP[k])}</small></span></label>`).join('');

  function inviteUser() {
    const m = modal({
      title: 'Invitar administrador', size: 'lg',
      body: `<form id="inv" novalidate><div class="fields">
        <div class="field"><label for="i-name">Nombre completo<span class="req">*</span></label><input class="input" id="i-name" name="full_name" required><span class="error-text">Escribe el nombre.</span></div>
        <div class="field"><label for="i-email">Correo institucional<span class="req">*</span></label><input class="input" id="i-email" name="email" type="email" required><span class="error-text">Correo inválido.</span></div>
        <div class="field full"><label for="i-school">Escuela</label><select class="input" id="i-school" name="school_id">${options(state.schools, '', { placeholder: 'Sin escuela asignada' })}</select></div>
        <div class="field full"><span class="field-label">Rol</span>${roleRadios('director')}</div></div>
        <div class="notice" style="margin-top:16px">${icon('mail')}<div>La persona recibirá un correo con un enlace para crear su contraseña. La contraseña nunca es visible para ningún administrador.</div></div></form>`,
      footer: `<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>${icon('send')} Enviar invitación</button>`,
    });
    m.$('[data-ok]').onclick = async (e) => {
      const form = m.$('#inv');
      const name = form.full_name.value.trim(); const email = form.email.value.trim();
      form.full_name.closest('.field').classList.toggle('has-error', !name);
      form.email.closest('.field').classList.toggle('has-error', !isValidEmail(email));
      if (!name || !isValidEmail(email)) return;
      const btn = e.currentTarget; setBusy(btn, true);
      try {
        await adminAction('invite', { full_name: name, email, role: form.querySelector('[name=role]:checked').value, school_id: form.school_id.value || null });
        toast(`Invitación enviada a ${email}.`); m.close(); await users();
      } catch (err) { toast(errMsg(err), 'error'); } finally { setBusy(btn, false); }
    };
  }

  function editUser(s) {
    const m = modal({
      title: 'Editar administrador', subtitle: s.email, size: 'lg',
      body: `<form id="ed"><div class="fields">
        <div class="field full"><label for="e-name">Nombre completo</label><input class="input" id="e-name" name="full_name" value="${esc(s.full_name)}"></div>
        <div class="field full"><label for="e-school">Escuela</label><select class="input" id="e-school" name="school_id">${options(state.schools, s.school_id, { placeholder: 'Sin escuela asignada' })}</select></div>
        <div class="field full"><span class="field-label">Rol</span>${roleRadios(s.role)}</div></div></form>`,
      footer: `<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>${icon('save')} Guardar</button>`,
    });
    m.$('[data-ok]').onclick = async (e) => {
      const form = m.$('#ed'); const btn = e.currentTarget; setBusy(btn, true);
      try {
        await updateProfile(s.id, { full_name: form.full_name.value.trim(), school_id: form.school_id.value ? Number(form.school_id.value) : null, role: form.querySelector('[name=role]:checked').value });
        toast('Cambios guardados.'); m.close(); await users();
      } catch (err) { toast(errMsg(err), 'error'); } finally { setBusy(btn, false); }
    };
  }

  async function assignEvents(s) {
    const m = modal({ title: 'Asignar eventos', subtitle: s.full_name || s.email, size: 'lg', body: loadingHTML(),
      footer: `<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>${icon('save')} Guardar asignaciones</button>` });
    try {
      const [{ events }, current] = await Promise.all([listEvents(), assignmentsForUser(s.id)]);
      const own = events.filter((e) => e.created_by === s.id);
      const others = events.filter((e) => e.created_by !== s.id).sort((a, b) => b.event_date.localeCompare(a.event_date));
      m.$('.modal-body').innerHTML = `
        <p class="muted">Los eventos creados por esta persona (${own.length}) ya están bajo su administración. Marca otros eventos que deba gestionar.</p>
        <div class="search" style="margin-bottom:12px">${icon('search')}<input class="input" id="as-q" placeholder="Filtrar eventos"></div>
        <div class="table-wrap" style="max-height:420px;overflow:auto"><table class="table"><thead><tr><th class="col-check"></th><th>Evento</th><th>Fecha</th><th>Datos sensibles</th></tr></thead><tbody>
          ${others.map((e) => { const a = current.find((x) => x.event_id === e.id); return `<tr data-name="${esc(norm(e.name))}">
            <td><input type="checkbox" data-ev="${e.id}" ${a ? 'checked' : ''} aria-label="Asignar"></td><td>${esc(e.name)}</td><td class="nowrap">${fmtDate(e.event_date, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
            <td><input type="checkbox" data-sv="${e.id}" ${!a || a.can_view_sensitive ? 'checked' : ''} aria-label="Datos sensibles"></td></tr>`; }).join('') || '<tr><td colspan="4" class="muted">No hay otros eventos.</td></tr>'}
        </tbody></table></div>`;
      refreshIcons();
      m.$('#as-q').addEventListener('input', (e) => { const q = norm(e.target.value); m.$$('tr[data-name]').forEach((tr) => { tr.style.display = tr.dataset.name.includes(q) ? '' : 'none'; }); });
      m.$('[data-ok]').onclick = async (ev) => {
        const list = m.$$('[data-ev]').filter((c) => c.checked).map((c) => ({ event_id: c.dataset.ev, can_view_sensitive: m.$(`[data-sv="${c.dataset.ev}"]`).checked }));
        const btn = ev.currentTarget; setBusy(btn, true);
        try { await setUserAssignments(s.id, list, current); toast('Asignaciones actualizadas.'); m.close(); } catch (err) { toast(errMsg(err), 'error'); } finally { setBusy(btn, false); }
      };
    } catch (e) { m.$('.modal-body').innerHTML = `<div class="notice danger">${esc(errMsg(e))}</div>`; }
  }

  // ---------------------------------------------------------- Historial
  const lf = { entity: '', from: '', to: '', page: 0 };
  async function log() {
    body.innerHTML = `
      <div class="toolbar">
        <div class="field"><label for="le">Elemento</label><select class="input" id="le">${options(ENTITIES, lf.entity, { placeholder: 'Todos' })}</select></div>
        <div class="field"><label for="lf">Desde</label><input class="input" type="date" id="lf" value="${lf.from}"></div>
        <div class="field"><label for="lt">Hasta</label><input class="input" type="date" id="lt" value="${lf.to}"></div>
      </div><div id="lt-body">${loadingHTML()}</div>`;
    const reload = () => { lf.page = 0; log(); };
    body.querySelector('#le').onchange = (e) => { lf.entity = e.target.value; reload(); };
    body.querySelector('#lf').onchange = (e) => { lf.from = e.target.value; reload(); };
    body.querySelector('#lt').onchange = (e) => { lf.to = e.target.value; reload(); };
    try {
      const { rows, count } = await activityLog({ ...lf, size: 50 });
      const pages = Math.max(1, Math.ceil(count / 50));
      body.querySelector('#lt-body').innerHTML = rows.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Elemento</th><th>Detalle</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td class="nowrap">${fmtDateTime(r.occurred_at)}</td><td>${esc(r.actor_email || 'Sistema')}</td><td>${esc(ACTIONS[r.action] || r.action)}</td><td>${esc(ENTITIES[r.entity] || r.entity)}</td>
          <td>${esc(r.summary || '')}${r.changes ? `<div class="cell-sub">Campos: ${esc(Object.keys(r.changes).join(', '))}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>
        <div class="table-footer"><span>${fmtNum(count)} movimientos</span><span style="display:flex;gap:8px;align-items:center">
          <button class="btn btn-sm" id="pp" ${lf.page === 0 ? 'disabled' : ''}>Anterior</button> Página ${lf.page + 1} de ${pages}
          <button class="btn btn-sm" id="pn" ${lf.page >= pages - 1 ? 'disabled' : ''}>Siguiente</button></span></div>`
        : emptyHTML({ ic: 'history', title: 'Sin movimientos en este periodo' });
      refreshIcons();
      body.querySelector('#pp')?.addEventListener('click', () => { lf.page--; log(); });
      body.querySelector('#pn')?.addEventListener('click', () => { lf.page++; log(); });
    } catch (e) { body.querySelector('#lt-body').innerHTML = `<div class="notice danger">${esc(errMsg(e))}</div>`; }
  }

  el.querySelector('#invite').onclick = inviteUser;
  el.querySelectorAll('[data-t]').forEach((b) => b.onclick = () => {
    tab = b.dataset.t; el.querySelectorAll('[data-t]').forEach((x) => x.classList.toggle('active', x === b));
    el.querySelector('#invite').style.display = tab === 'users' ? '' : 'none';
    (tab === 'users' ? users : log)();
  });
  await users();
}
