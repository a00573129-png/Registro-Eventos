// Formulario de alta / edición de asistente
import { state } from '../../state.js';
import { registerAttendee, updateRegistration } from '../../data.js';
import { esc, icon, modal, options, toast, errMsg, setBusy, isValidEmail, readForm } from '../../ui.js';
import { GUEST_TYPES, STATUS, DIETS, ALLERGENS, STANDARD_FIELDS, DEFAULT_FORM_CONFIG } from '../../constants.js';

const yesNo = (name, val) => `
  <div class="chips">
    <label class="chip-check"><input type="radio" name="${name}" value="true" ${val === true ? 'checked' : ''}><span>Sí</span></label>
    <label class="chip-check"><input type="radio" name="${name}" value="false" ${val === false ? 'checked' : ''}><span>No</span></label>
  </div>`;

function customInput(f, val) {
  const id = `cf-${f.key}`; const req = f.required ? 'required' : '';
  const label = `<label for="${id}">${esc(f.label)}${f.required ? '<span class="req">*</span>' : ''}</label>`;
  const err = '<span class="error-text">Campo obligatorio.</span>';
  switch (f.type) {
    case 'textarea': return `<div class="field full">${label}<textarea class="input" id="${id}" data-cf="${f.key}" ${req}>${esc(val)}</textarea>${err}</div>`;
    case 'number': return `<div class="field">${label}<input class="input" type="number" id="${id}" data-cf="${f.key}" value="${esc(val)}" ${req}>${err}</div>`;
    case 'date': return `<div class="field">${label}<input class="input" type="date" id="${id}" data-cf="${f.key}" value="${esc(val)}" ${req}>${err}</div>`;
    case 'select': return `<div class="field">${label}<select class="input" id="${id}" data-cf="${f.key}" ${req}>${options(Object.fromEntries((f.options || []).map((o) => [o, o])), val, { placeholder: 'Selecciona' })}</select>${err}</div>`;
    case 'checkbox': return `<div class="field"><label class="check" style="margin-top:28px"><input type="checkbox" data-cf="${f.key}" ${val ? 'checked' : ''}> ${esc(f.label)}</label></div>`;
    default: return `<div class="field">${label}<input class="input" id="${id}" data-cf="${f.key}" value="${esc(val)}" ${req}>${err}</div>`;
  }
}

export function openAttendeeForm({ event, reg = null, healthAllowed, onSaved }) {
  const p = reg?.person || {};
  const h = reg?.health || {};
  const fc = event.form_config || DEFAULT_FORM_CONFIG;
  const std = { ...DEFAULT_FORM_CONFIG.standard, ...(fc.standard || {}) };
  const custom = fc.custom || [];
  const answers = reg?.custom_answers || {};
  const defaultStatus = event.requires_confirmation ? 'pendiente' : 'registrado';
  const otherAllergies = (h.allergies || []).filter((a) => !ALLERGENS.includes(a));

  const stdField = (k, type = 'text') => std[k]?.enabled ? `
    <div class="field"><label for="a-${k}">${esc(STANDARD_FIELDS[k])}${std[k].required ? '<span class="req">*</span>' : ' <span class="muted">(opcional)</span>'}</label>
      <input class="input" id="a-${k}" name="${k}" type="${type}" value="${esc(p[k])}" ${std[k].required ? 'required' : ''}><span class="error-text">Campo obligatorio.</span></div>` : '';

  const body = `
    <form id="att-form" novalidate>
      <h3 class="modal-sub">Datos personales</h3>
      <div class="fields">
        <div class="field"><label for="a-first">Nombre<span class="req">*</span></label><input class="input" id="a-first" name="first_name" required value="${esc(p.first_name)}"><span class="error-text">Escribe el nombre.</span></div>
        <div class="field"><label for="a-last">Apellidos<span class="req">*</span></label><input class="input" id="a-last" name="last_name" required value="${esc(p.last_name)}"><span class="error-text">Escribe los apellidos.</span></div>
        <div class="field"><label for="a-email">Correo electrónico<span class="req">*</span></label><input class="input" id="a-email" name="email" type="email" required value="${esc(p.email)}">
          <span class="error-text">Escribe un correo válido.</span>${reg ? '<span class="hint">El correo identifica a la persona en todos los eventos.</span>' : '<span class="hint">Si la persona ya existe en la plataforma, se reutilizan sus datos.</span>'}</div>
        ${stdField('phone', 'tel')}
        ${stdField('institutional_id')}
        <div class="field"><label for="a-school">Escuela<span class="req">*</span></label><select class="input" id="a-school" name="school_id" required>${options(state.schools, p.school_id, { placeholder: 'Selecciona la escuela' })}</select><span class="error-text">Selecciona la escuela.</span></div>
        ${stdField('program')}
        ${stdField('organization')}
        ${stdField('position')}
      </div>

      <h3 class="modal-sub">Registro</h3>
      <div class="fields">
        <div class="field"><label for="a-type">Tipo de invitado<span class="req">*</span></label><select class="input" id="a-type" name="guest_type" required>${options(GUEST_TYPES, reg?.guest_type || 'estudiante')}</select></div>
        <div class="field"><label for="a-status">Estatus de registro<span class="req">*</span></label><select class="input" id="a-status" name="status" required>${options(STATUS, reg?.status || defaultStatus)}</select></div>
        ${custom.map((f) => customInput(f, answers[f.key])).join('')}
      </div>

      ${event.food_enabled ? `
      <h3 class="modal-sub">Alimentación</h3>
      <div class="fields">
        <div class="field"><span class="field-label">¿Requiere alimentos?</span>${yesNo('requires_food', reg ? reg.requires_food : null)}</div>
        <div class="field"><label for="a-diet">Tipo de alimentación</label><select class="input" id="a-diet" name="diet_type">${options(DIETS, reg?.diet_type, { placeholder: 'Sin especificar' })}</select></div>
        <div class="field full" id="diet-other-wrap" style="${reg?.diet_type === 'otra' ? '' : 'display:none'}"><label for="a-diet-other">Especifica el tipo de alimentación</label><input class="input" id="a-diet-other" name="diet_other" value="${esc(reg?.diet_other)}"></div>
      </div>
      ${healthAllowed ? `
      <div class="notice warn" style="margin-top:20px">${icon('lock')}<div><p><strong>Información de acceso restringido.</strong> Alergias y restricciones solo son visibles para los administradores autorizados de este evento.</p></div></div>
      <div class="fields">
        <div class="field full"><span class="field-label">¿Tiene alguna alergia alimentaria?</span>${yesNo('has_allergies', reg ? !!h.has_allergies : null)}</div>
        <div class="field full" id="allergy-wrap" style="${h.has_allergies ? '' : 'display:none'}">
          <span class="field-label">Alergias específicas</span>
          <div class="chips">${ALLERGENS.map((a) => `<label class="chip-check"><input type="checkbox" name="allergies" data-multi value="${esc(a)}" ${(h.allergies || []).includes(a) ? 'checked' : ''}><span>${esc(a)}</span></label>`).join('')}</div>
          <input class="input" name="allergies_other" placeholder="Otras alergias, separadas por coma" value="${esc(otherAllergies.join(', '))}" style="margin-top:8px">
        </div>
        <div class="field full"><span class="field-label">¿Tiene alguna restricción alimentaria?</span>${yesNo('has_restrictions', reg ? !!h.has_restrictions : null)}
          <span class="hint">Por ejemplo, alimentos que no consume por motivos religiosos, culturales o personales. No es lo mismo que una alergia.</span></div>
        <div class="field full" id="restr-wrap" style="${h.has_restrictions ? '' : 'display:none'}"><label for="a-restr">Restricciones o alimentos que no consume</label><input class="input" id="a-restr" name="restrictions" value="${esc(h.restrictions)}"></div>
        <div class="field full"><label for="a-food-notes">Observaciones adicionales</label><textarea class="input" id="a-food-notes" name="food_notes" rows="2">${esc(h.notes)}</textarea></div>
      </div>` : `<div class="notice" style="margin-top:20px">${icon('lock')}<div>No tienes autorización para consultar ni capturar alergias y restricciones en este evento.</div></div>`}` : ''}
    </form>`;

  const m = modal({
    title: reg ? 'Editar asistente' : 'Agregar asistente', subtitle: event.name, size: 'lg', body,
    footer: `<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-save>${icon('save')} Guardar</button>`,
  });
  const form = m.$('#att-form');

  const toggle = (name, wrap) => form.querySelectorAll(`[name=${name}]`).forEach((r) => r.addEventListener('change', () => {
    m.$(wrap).style.display = form.querySelector(`[name=${name}]:checked`)?.value === 'true' ? '' : 'none';
  }));
  if (event.food_enabled) {
    m.$('#a-diet').addEventListener('change', (e) => { m.$('#diet-other-wrap').style.display = e.target.value === 'otra' ? '' : 'none'; });
    if (healthAllowed) { toggle('has_allergies', '#allergy-wrap'); toggle('has_restrictions', '#restr-wrap'); }
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); m.$('[data-save]').click(); });

  m.$('[data-save]').addEventListener('click', async (e) => {
    let ok = true; let first = null;
    form.querySelectorAll('[required]').forEach((inp) => {
      const bad = !inp.value.trim() || (inp.type === 'email' && !isValidEmail(inp.value));
      inp.closest('.field')?.classList.toggle('has-error', bad);
      if (bad) { ok = false; first ||= inp; }
    });
    if (!ok) { first.focus(); toast('Revisa los campos obligatorios.', 'warn'); return; }

    const v = readForm(form);
    const person = {
      first_name: v.first_name, last_name: v.last_name, email: v.email.toLowerCase(),
      school_id: Number(v.school_id),
      phone: v.phone ?? null, institutional_id: v.institutional_id ?? null, program: v.program ?? null,
      organization: v.organization ?? null, position: v.position ?? null,
    };
    // En edición no se envían campos ocultos para no borrar datos existentes
    for (const k of Object.keys(STANDARD_FIELDS)) if (!std[k]?.enabled) delete person[k];

    const custom_answers = { ...answers };
    form.querySelectorAll('[data-cf]').forEach((inp) => {
      custom_answers[inp.dataset.cf] = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' && inp.value !== '' ? Number(inp.value) : inp.value || null;
    });
    const registration = { guest_type: v.guest_type, status: v.status, custom_answers };
    let health = null;
    if (event.food_enabled) {
      registration.requires_food = v.requires_food === 'true';
      registration.diet_type = v.diet_type || null;
      registration.diet_other = v.diet_type === 'otra' ? v.diet_other : null;
      if (healthAllowed) {
        const hasA = v.has_allergies === 'true'; const hasR = v.has_restrictions === 'true';
        const extra = (v.allergies_other || '').split(',').map((s) => s.trim()).filter(Boolean);
        const allergies = hasA ? [...new Set([...(v.allergies || []), ...extra])] : [];
        if (hasA && !allergies.length) { toast('Indica al menos una alergia o marca "No".', 'warn'); return; }
        health = { has_allergies: hasA, allergies, has_restrictions: hasR, restrictions: hasR ? v.restrictions : null, notes: v.food_notes };
      }
    }

    const btn = e.currentTarget; setBusy(btn, true);
    try {
      if (reg) await updateRegistration(reg, person, registration, health, healthAllowed);
      else await registerAttendee(event.id, person, registration, health);
      toast(reg ? 'Asistente actualizado.' : 'Asistente registrado.');
      m.close();
      onSaved && onSaved();
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally { setBusy(btn, false); }
  });
}
