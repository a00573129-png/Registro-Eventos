// Control de asistencia: búsqueda rápida, marcado y lectura de código QR
import { setStatus, checkInByToken } from '../../data.js';
import { esc, icon, refreshIcons, fmtNum, pct, fullName, toast, errMsg, statusBadge, fmtDateTime, debounce, norm, emptyHTML } from '../../ui.js';
import { GUEST_TYPES } from '../../constants.js';
import { schoolCode } from '../../state.js';

const LIMIT = 80;

export function attendanceKpis(regs) {
  const active = regs.filter((r) => r.status !== 'cancelo');
  const attended = regs.filter((r) => r.status === 'asistio').length;
  return {
    registered: active.length,
    confirmed: regs.filter((r) => r.status === 'confirmado' || r.status === 'asistio').length,
    attended,
    absent: regs.filter((r) => r.status === 'no_asistio').length,
    rate: pct(attended, active.length),
  };
}

export function renderAttendance(box, ctx) {
  const { event } = ctx;
  const ui = ctx.ui.attn ||= { q: '', show: 'pending' };

  box.innerHTML = `
    <section class="section"><div class="kpis" id="k"></div></section>
    <div class="grid-2" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr);align-items:end;margin-bottom:24px">
      <div class="field"><label for="qq">Búsqueda rápida</label>
        <div class="search search-xl">${icon('search')}<input class="input" id="qq" type="search" autocomplete="off" placeholder="Nombre, apellidos, procedencia o correo" value="${esc(ui.q)}"></div></div>
      <form class="field" id="tokform"><label for="tok">Código QR / código de acceso</label>
        <div style="display:flex;gap:8px"><input class="input" id="tok" autocomplete="off" placeholder="Escanea o escribe el código"><button class="btn btn-dark" type="submit">${icon('scan-line')}</button></div></form>
    </div>
    <div class="tabs" style="margin-bottom:0">
      ${[['pending', 'Por llegar'], ['done', 'Asistieron'], ['all', 'Todos']].map(([k, l]) => `<button data-show="${k}" class="${ui.show === k ? 'active' : ''}">${l}</button>`).join('')}
    </div>
    <div id="list"></div>`;
  refreshIcons();
  const $ = (s) => box.querySelector(s);

  function kpis() {
    const k = attendanceKpis(ctx.regs);
    const c = (l, v, accent) => `<div class="kpi"><div class="kpi-label">${l}</div><div class="kpi-value ${accent ? 'accent' : ''}">${v}</div></div>`;
    $('#k').innerHTML = c('Registrados', fmtNum(k.registered)) + c('Confirmados', fmtNum(k.confirmed)) + c('Asistieron', fmtNum(k.attended), true) + c('Ausentes', fmtNum(k.absent)) + c('Porcentaje de asistencia', `${k.rate}%`, true);
  }

  function list() {
    const q = norm(ui.q);
    let rows = ctx.regs.filter((r) => r.status !== 'cancelo' &&
      (ui.show === 'all' || (ui.show === 'done' ? r.status === 'asistio' : r.status !== 'asistio')) &&
      (!q || norm(`${r.person?.first_name} ${r.person?.last_name} ${r.person?.email || ''} ${r.person?.institutional_id || ''} ${r.person?.organization || ''}`).includes(q)));
    rows.sort((a, b) => `${a.person?.last_name} ${a.person?.first_name}`.localeCompare(`${b.person?.last_name} ${b.person?.first_name}`, 'es'));
    const total = rows.length; rows = rows.slice(0, LIMIT);
    if (!total) {
      $('#list').innerHTML = `<div style="margin-top:24px">${emptyHTML({ ic: q ? 'search-x' : 'check-check', title: q ? 'Sin coincidencias' : ui.show === 'pending' ? 'Todas las personas registradas ya llegaron' : 'Sin registros', text: q ? 'Verifica la ortografía o busca por correo.' : '' })}</div>`;
      refreshIcons(); return;
    }
    $('#list').innerHTML = `<div class="checkin-list">${rows.map((r) => `
      <div class="checkin-row ${r.status === 'asistio' ? 'done' : ''}">
        <div><div class="name">${esc(r.person?.last_name)}, ${esc(r.person?.first_name)}</div>
          <div class="meta">${r.person?.position ? `<span>${esc(r.person.position)}</span>` : ''}${r.person?.organization ? `<span>${esc(r.person.organization)}</span>` : ''}<span>${esc(GUEST_TYPES[r.guest_type])}</span>
          ${r.checked_in_at ? `<span>${icon('clock', 'icon-sm')} Llegó: ${fmtDateTime(r.checked_in_at)}</span>` : ''}</div></div>
        <div>${statusBadge(r.status)}</div>
        <div class="btns">
          ${r.status === 'asistio'
            ? `<button class="btn btn-sm" data-st="${r.id}" data-v="${event.requires_confirmation ? 'confirmado' : 'registrado'}">${icon('undo-2', 'icon-sm')} Deshacer</button>`
            : `<button class="btn btn-primary" data-st="${r.id}" data-v="asistio">${icon('check')} Asistió</button>
               <button class="btn" data-st="${r.id}" data-v="no_asistio" ${r.status === 'no_asistio' ? 'disabled' : ''}>No asistió</button>`}
        </div>
      </div>`).join('')}</div>
      ${total > LIMIT ? `<p class="hint" style="margin-top:12px">Se muestran ${LIMIT} de ${fmtNum(total)}. Usa la búsqueda para encontrar a una persona.</p>` : ''}`;
    refreshIcons();
    box.querySelectorAll('[data-st]').forEach((b) => b.onclick = async () => {
      const r = ctx.regs.find((x) => x.id === b.dataset.st);
      b.disabled = true;
      try {
        await setStatus([r.id], b.dataset.v);
        r.status = b.dataset.v; r.checked_in_at = b.dataset.v === 'asistio' ? new Date().toISOString() : null;
        toast(b.dataset.v === 'asistio' ? `${fullName(r.person)}: asistencia registrada.` : `${fullName(r.person)}: ${b.dataset.v === 'no_asistio' ? 'marcado como ausente' : 'asistencia revertida'}.`);
        kpis(); list();
        if (ui.q && b.dataset.v === 'asistio') { $('#qq').select(); }
      } catch (e) { toast(errMsg(e), 'error'); b.disabled = false; }
    });
  }

  $('#qq').addEventListener('input', debounce((e) => { ui.q = e.target.value; list(); }, 80));
  box.querySelectorAll('[data-show]').forEach((b) => b.onclick = () => { ui.show = b.dataset.show; box.querySelectorAll('[data-show]').forEach((x) => x.classList.toggle('active', x === b)); list(); });
  $('#tokform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = $('#tok').value.trim();
    const token = (raw.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0];
    if (!token) { toast('El código no tiene un formato válido.', 'warn'); return; }
    try {
      const res = await checkInByToken(token, event.id);
      toast(res.previous_status === 'asistio' ? `${res.full_name} ya tenía asistencia registrada.` : `${res.full_name}: asistencia registrada.`);
      $('#tok').value = '';
      await ctx.reload();
    } catch (err) { toast(errMsg(err), 'error'); }
    $('#tok').focus();
  });

  kpis(); list();
  return { redraw: () => { kpis(); list(); } };
}
