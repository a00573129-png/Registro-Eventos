// Panel de control de alimentos y restricciones alimentarias
import { esc, icon, refreshIcons, fmtNum, fullName, toast, errMsg, emptyHTML } from '../../ui.js';
import { DIETS } from '../../constants.js';
import { foodSummary, exportCatering } from './reports.js';
import { openAttendeeForm } from './attendee-form.js';

export function renderFood(box, ctx) {
  const { event, healthAllowed } = ctx;
  const ui = ctx.ui.food ||= { onlySpecial: false };

  if (!event.food_enabled) {
    box.innerHTML = emptyHTML({ ic: 'utensils', title: 'Sección de alimentos desactivada', text: 'Activa “Habilitar sección de alimentos” en la configuración del evento para capturar preferencias, alergias y restricciones.', action: `<a class="btn" href="#/eventos/${event.id}/editar">Editar configuración</a>` });
    refreshIcons(); return;
  }

  const s = foodSummary(ctx.regs, { sensitive: healthAllowed });
  const count = (fn) => s.eat.filter(fn).length;
  const special = (r) => r.diet_type && r.diet_type !== 'omnivora' || r.health?.has_allergies || r.health?.has_restrictions || r.health?.notes;
  const rows = (ui.onlySpecial ? s.eat.filter(special) : s.eat)
    .sort((a, b) => `${a.person?.last_name}`.localeCompare(`${b.person?.last_name}`, 'es'));
  const allergyRows = Object.entries(s.allergyCounts).sort((a, b) => b[1] - a[1]);
  const k = (label, v, note = '') => `<div class="kpi"><div class="kpi-label">${label}</div><div class="kpi-value">${fmtNum(v)}</div>${note ? `<div class="kpi-note">${note}</div>` : ''}</div>`;

  box.innerHTML = `
    <div class="section-head"><p>Conteos sobre registros activos (excluye cancelaciones e inasistencias). Se actualizan automáticamente.</p>
      <div class="page-actions"><div class="dropdown"><button class="btn btn-primary" data-dropdown>${icon('truck')} Resumen para proveedor</button>
        <div class="dropdown-menu"><button data-cat="xlsx">${icon('file-spreadsheet')} Excel</button><button data-cat="pdf">${icon('file')} PDF</button></div></div></div>
    </div>
    ${healthAllowed ? `<div class="notice warn">${icon('lock')}<div>Esta vista contiene <strong>información de salud de acceso restringido</strong>. Compártela únicamente con el responsable del servicio de alimentos.</div></div>`
      : `<div class="notice">${icon('lock')}<div>No tienes autorización para ver alergias ni restricciones de este evento. Solo se muestran preferencias de alimentación.</div></div>`}
    <section class="section"><div class="kpis">
      ${k('Requieren alimentos', s.eat.length)}
      ${k('Vegetarianas', count((r) => r.diet_type === 'vegetariana'))}
      ${k('Veganas', count((r) => r.diet_type === 'vegana'))}
      ${k('Pescetarianas', count((r) => r.diet_type === 'pescetariana'))}
      ${healthAllowed ? k('Con alergias', count((r) => r.health?.has_allergies), 'Requieren atención especial') + k('Con restricciones', count((r) => r.health?.has_restrictions)) : ''}
    </div></section>
    ${healthAllowed && allergyRows.length ? `<section class="section"><div class="section-head"><h2>Alergias por tipo</h2></div>
      <div class="table-wrap" style="max-width:560px"><table class="table"><thead><tr><th>Alergia</th><th class="num">Personas</th></tr></thead>
      <tbody>${allergyRows.map(([a, n]) => `<tr><td>${esc(a)}</td><td class="num">${fmtNum(n)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
    <section class="section">
      <div class="section-head"><h2>Necesidades individuales</h2>
        <label class="check"><input type="checkbox" id="only" ${ui.onlySpecial ? 'checked' : ''}> Mostrar solo personas con necesidades especiales</label></div>
      ${rows.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Asistente</th><th>Alimentación</th>
        ${healthAllowed ? '<th>Alergias</th><th>Restricciones</th><th>Observaciones</th>' : ''}<th class="actions"></th></tr></thead>
        <tbody>${rows.map((r) => `<tr>
          <td><div class="cell-main">${esc(fullName(r.person))}</div><div class="cell-sub">${esc([r.person?.position, r.person?.organization].filter(Boolean).join(' · '))}</div></td>
          <td>${esc(r.diet_type === 'otra' ? `Otra: ${r.diet_other || ''}` : DIETS[r.diet_type] || 'Sin especificar')}</td>
          ${healthAllowed ? `<td>${r.health?.has_allergies ? `<strong style="color:var(--danger)">${esc((r.health.allergies || []).join(', '))}</strong>` : '<span class="muted">No</span>'}</td>
            <td>${r.health?.has_restrictions ? esc(r.health.restrictions || 'Sí') : '<span class="muted">No</span>'}</td>
            <td>${esc(r.health?.notes || '')}</td>` : ''}
          <td class="actions"><button class="btn btn-sm btn-ghost" data-edit="${r.id}" aria-label="Editar">${icon('pencil', 'icon-sm')}</button></td>
        </tr>`).join('')}</tbody></table></div>`
      : emptyHTML({ ic: 'utensils', title: 'Sin registros', text: ui.onlySpecial ? 'Nadie tiene necesidades especiales registradas.' : 'Aún no hay personas que requieran alimentos.' })}
    </section>`;
  refreshIcons();

  box.querySelector('#only').onchange = (e) => { ui.onlySpecial = e.target.checked; renderFood(box, ctx); };
  box.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () =>
    openAttendeeForm({ event, reg: ctx.regs.find((r) => r.id === b.dataset.edit), healthAllowed, onSaved: ctx.reload, regs: ctx.regs }));
  box.querySelectorAll('[data-cat]').forEach((b) => b.onclick = () => {
    try { exportCatering(b.dataset.cat, event, ctx.regs, { sensitive: healthAllowed }); toast('Resumen generado.'); } catch (e) { toast(errMsg(e), 'error'); }
  });
}
