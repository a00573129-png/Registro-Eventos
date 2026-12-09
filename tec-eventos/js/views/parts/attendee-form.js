// Formulario breve de alta / edición de asistente
// Visibles: nombre, apellidos, puesto, procedencia y (opcional) alimentación.
// "Más datos" agrupa el resto: correo, teléfono, tipo de invitado, estatus, etc.
import { state, attendeeSchools } from '../../state.js';
import { registerAttendee, updateRegistration } from '../../data.js';
import { esc, icon, modal, options, toast, errMsg, setBusy, isValidEmail, readForm, schoolFromText, refreshIcons } from '../../ui.js';
import { GUEST_TYPES, STATUS, DIETS, ALLERGENS, STANDARD_FIELDS, DEFAULT_FORM_CONFIG, TEMPLATES } from '../../constants.js';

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

// Sugerencias para el campo Procedencia: escuelas del Tec + procedencias ya capturadas en el evento
function originSuggestions(regs = []) {
  const set = new Set(attendeeSchools().filter((s) => s.id !== 5).map((s) => s.name));
  for (const r of regs) if (r.person?.organization) set.add(r.person.organization);
  return [...set].sort((a, b) => a.localeCompare(b, 'es'));
}

const guestFromSchool = (sid) => (sid && sid !== 5 ? 'estudiante' : sid === 5 ? 'externo' : 'otro');

export function openAttendeeForm({ event, reg = null, healthAllowed, onSaved, regs = [] }) {
  const p = reg?.person || {};
  const h = reg?.health || {};
  const fc = event.form_config || DEFAULT_FORM_CONFIG;
  const std = { ...DEFAULT_FORM_CONFIG.standard, ...(fc.standard || {}) };
  const custom = fc.custom || [];
  const answers = reg?.custom_answers || {};
  const defaultStatus = event.requires_confirmation ? 'pendiente' : 'registrado';
  const otherAllergies = (h.allergies || []).filter((a) => !ALLERGENS.includes(a));
  const origin = p.organization || (p.school_id && p.school_id !== 5 ? state.schools.find((s) => s.id === p.school_id)?.name : '') || '';

  // Campos opcionales marcados como obligatorios en el evento se muestran arriba
  const stdField = (k, type = 'text') => std[k]?.enabled ? `
    <div class="field"><label for="a-${k}">${esc(STANDARD_FIELDS[k])}${std[k].required ? '<span class="req">*</span>' : ''}</label>
      <input class="input" id="a-${k}" name="${k}" type="${type}" value="${esc(p[k])}" ${std[k].required ? 'required' : ''}><span class="error-text">${k === 'email' ? 'Escribe un correo válido.' : 'Campo obligatorio.'}</span></div>` : '';
  const types = { email: 'email', phone: 'tel' };
  const reqStd = Object.keys(STANDARD_FIELDS).filter((k) => std[k]?.enabled && std[k].required);
  const optStd = Object.keys(STANDARD_FIELDS).filter((k) => std[k]?.enabled && !std[k].required);
  const reqCustom = custom.filter((f) => f.required); const optCustom = custom.filter((f) => !f.required);
  const hasFood = event.food_enabled;
  const labels = fc.labels || {};
  const tdef = TEMPLATES[event.registration_template || fc.template || 'personalizado'];
  // Personalizado: todos los campos activados en "Mostrar" aparecen a la vista
  const mainKeys = tdef?.fields ? tdef.fields.map(([k]) => k) : ['first_name', 'last_name', 'position', 'organization', ...reqStd, ...optStd];
  const extraKeys = ['position', 'organization', ...optStd].filter((k) => !mainKeys.includes(k));

  function fieldHTML(k) {
    if (k === 'first_name') return `<div class="field"><label for="a-first">${esc(labels.first_name || 'Nombre')}<span class="req">*</span></label><input class="input" id="a-first" name="first_name" required value="${esc(p.first_name)}" autocomplete="off"><span class="error-text">Escribe el nombre.</span></div>`;
    if (k === 'last_name') return `<div class="field"><label for="a-last">${esc(labels.last_name || 'Apellidos')}<span class="req">*</span></label><input class="input" id="a-last" name="last_name" required value="${esc(p.last_name)}" autocomplete="off"><span class="error-text">Escribe los apellidos.</span></div>`;
    if (k === 'position') return `<div class="field"><label for="a-position">${esc(labels.position || 'Puesto')}${tdef?.fields && mainKeys.includes('position') ? '<span class="req">*</span>' : ''}</label><input class="input" id="a-position" name="position" value="${esc(p.position)}" ${tdef?.fields && mainKeys.includes('position') ? 'required' : ''} placeholder="Ej. Director de Finanzas"><span class="error-text">Campo obligatorio.</span></div>`;
    if (k === 'organization') {
      const req = tdef?.fields && mainKeys.includes('organization');
      return `<div class="field"><label for="a-origin">${esc(labels.organization || 'Procedencia')}${req ? '<span class="req">*</span>' : ''}</label>
        <input class="input" id="a-origin" name="organization" list="origin-list" value="${esc(origin)}" placeholder="Escuela, empresa u organización" autocomplete="off" ${req ? 'required' : ''}>
        <datalist id="origin-list">${originSuggestions(regs).map((o) => `<option value="${esc(o)}">`).join('')}</datalist>
        <span class="error-text">Campo obligatorio.</span><span class="hint">Escríbela libremente o elige una sugerencia.</span></div>`;
    }
    const lbl = labels[k] || STANDARD_FIELDS[k];
    const req = mainKeys.includes(k) && (tdef?.fields || std[k]?.required);
    return `<div class="field"><label for="a-${k}">${esc(lbl)}${req ? '<span class="req">*</span>' : ''}</label>
      <input class="input" id="a-${k}" name="${k}" type="${types[k] || 'text'}" value="${esc(p[k])}" ${req ? 'required' : ''}><span class="error-text">${k === 'email' ? 'Escribe un correo válido.' : 'Campo obligatorio.'}</span></div>`;
  }
  const foodOpen = reg && (reg.requires_food || h.has_allergies || h.has_restrictions);

  const body = `
    <form id="att-form" novalidate>
      <div class="fields">
        ${mainKeys.map(fieldHTML).join('')}
        ${custom.map((f) => customInput(f, answers[f.key])).join('')}
      </div>

      ${hasFood ? `
      <details class="more" ${foodOpen ? 'open' : ''}>
        <summary>${icon('utensils', 'icon-sm')} Alimentación <span class="muted">(opcional)</span></summary>
        <div class="fields">
          <div class="field"><span class="field-label">¿Requiere alimentos?</span>${yesNo('requires_food', reg ? reg.requires_food : null)}</div>
          <div class="field"><label for="a-diet">Tipo de alimentación</label><select class="input" id="a-diet" name="diet_type">${options(DIETS, reg?.diet_type, { placeholder: 'Sin especificar' })}</select></div>
          <div class="field full" id="diet-other-wrap" style="${reg?.diet_type === 'otra' ? '' : 'display:none'}"><label for="a-diet-other">Especifica</label><input class="input" id="a-diet-other" name="diet_other" value="${esc(reg?.diet_other)}"></div>
          ${healthAllowed ? `
          <div class="field full"><span class="field-label">¿Tiene alguna alergia alimentaria?</span>${yesNo('has_allergies', reg ? !!h.has_allergies : null)}</div>
          <div class="field full" id="allergy-wrap" style="${h.has_allergies ? '' : 'display:none'}">
            <div class="chips">${ALLERGENS.map((a) => `<label class="chip-check"><input type="checkbox" name="allergies" data-multi value="${esc(a)}" ${(h.allergies || []).includes(a) ? 'checked' : ''}><span>${esc(a)}</span></label>`).join('')}</div>
            <input class="input" name="allergies_other" placeholder="Otras alergias, separadas por coma" value="${esc(otherAllergies.join(', '))}" style="margin-top:8px">
          </div>
          <div class="field full"><span class="field-label">¿Alguna restricción alimentaria?</span>${yesNo('has_restrictions', reg ? !!h.has_restrictions : null)}
            <span class="hint">Alimentos que no consume por motivos religiosos, culturales o personales. No es lo mismo que una alergia.</span></div>
          <div class="field full" id="restr-wrap" style="${h.has_restrictions ? '' : 'display:none'}"><label for="a-restr">¿Cuáles?</label><input class="input" id="a-restr" name="restrictions" value="${esc(h.restrictions)}"></div>
          <div class="field full"><label for="a-food-notes">Observaciones</label><input class="input" id="a-food-notes" name="food_notes" value="${esc(h.notes)}"></div>
          <p class="hint full">${icon('lock', 'icon-sm')} Alergias y restricciones solo las ven los administradores autorizados del evento.</p>` : ''}
        </div>
      </details>` : ''}

      <details class="more" ${reg ? '' : ''}>
        <summary>${icon('list-plus', 'icon-sm')} Más datos <span class="muted">(opcional)</span></summary>
        <div class="fields">
          ${extraKeys.map(fieldHTML).join('')}
          <div class="field"><label for="a-type">Tipo de invitado</label><select class="input" id="a-type" name="guest_type">${options(GUEST_TYPES, reg?.guest_type || guestFromSchool(schoolFromText(origin)))}</select></div>
          <div class="field"><label for="a-status">Estatus de registro</label><select class="input" id="a-status" name="status">${options(STATUS, reg?.status || defaultStatus)}</select></div>
          <div class="field full"><label for="a-school">Clasificación por escuela (para reportes)</label>
            <select class="input" id="a-school" name="school_id">${options(attendeeSchools(), p.school_id ?? schoolFromText(origin) ?? '', { placeholder: 'Sin clasificar' })}</select>
            <span class="hint">Se asigna sola según la procedencia. Cámbiala si no es correcta.</span></div>
        </div>
      </details>
    </form>`;

  const m = modal({
    title: reg ? 'Editar asistente' : 'Agregar asistente', subtitle: event.name, size: 'lg', body,
    footer: `<button class="btn" data-close>Cancelar</button>
      ${reg ? '' : `<button class="btn" data-save data-again>${icon('plus')} Guardar y agregar otro</button>`}
      <button class="btn btn-primary" data-save>${icon('save')} Guardar</button>`,
  });
  const form = m.$('#att-form');

  // La clasificación por escuela y el tipo de invitado siguen a la procedencia mientras no se cambien a mano
  let schoolTouched = !!reg; let typeTouched = !!reg;
  m.$('#a-school').addEventListener('change', () => { schoolTouched = true; });
  m.$('#a-type').addEventListener('change', () => { typeTouched = true; });
  m.$('#a-origin').addEventListener('input', (e) => {
    const sid = schoolFromText(e.target.value);
    if (!schoolTouched) m.$('#a-school').value = sid ?? '';
    if (!typeTouched) m.$('#a-type').value = guestFromSchool(sid);
  });

  const toggle = (name, wrap) => form.querySelectorAll(`[name=${name}]`).forEach((r) => r.addEventListener('change', () => {
    m.$(wrap).style.display = form.querySelector(`[name=${name}]:checked`)?.value === 'true' ? '' : 'none';
  }));
  if (hasFood) {
    m.$('#a-diet').addEventListener('change', (e) => {
      m.$('#diet-other-wrap').style.display = e.target.value === 'otra' ? '' : 'none';
      if (e.target.value && !form.querySelector('[name=requires_food]:checked')) form.querySelector('[name=requires_food][value=true]').checked = true;
    });
    if (healthAllowed) { toggle('has_allergies', '#allergy-wrap'); toggle('has_restrictions', '#restr-wrap'); }
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); m.$('[data-save]:not([data-again])').click(); });

  m.$$('[data-save]').forEach((btn) => btn.addEventListener('click', async () => {
    let ok = true; let first = null;
    form.querySelectorAll('[required], input[type=email]').forEach((inp) => {
      const empty = !inp.value.trim();
      const bad = (inp.required && empty) || (inp.type === 'email' && !empty && !isValidEmail(inp.value));
      inp.closest('.field')?.classList.toggle('has-error', bad);
      if (bad) { ok = false; first ||= inp; }
    });
    if (!ok) { first.closest('details')?.setAttribute('open', ''); first.focus(); toast('Revisa los campos marcados.', 'warn'); return; }

    const v = readForm(form);
    const person = {
      first_name: v.first_name, last_name: v.last_name,
      position: v.position, organization: v.organization,
      school_id: v.school_id ? Number(v.school_id) : schoolFromText(v.organization),
      email: v.email ? v.email.toLowerCase() : null,
      phone: v.phone ?? null, institutional_id: v.institutional_id ?? null, program: v.program ?? null,
    };
    // Los campos ocultos en este evento no se envían, para no borrar datos existentes
    for (const k of Object.keys(STANDARD_FIELDS)) if (!std[k]?.enabled) delete person[k];

    const custom_answers = { ...answers };
    form.querySelectorAll('[data-cf]').forEach((inp) => {
      custom_answers[inp.dataset.cf] = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' && inp.value !== '' ? Number(inp.value) : inp.value || null;
    });
    const registration = { guest_type: v.guest_type, status: v.status, custom_answers };
    let health = null;
    if (hasFood) {
      registration.requires_food = v.requires_food === 'true' || (!!v.diet_type && v.requires_food !== 'false');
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

    setBusy(btn, true);
    try {
      if (reg) await updateRegistration(reg, person, registration, health, healthAllowed);
      else await registerAttendee(event.id, person, registration, health);
      toast(reg ? 'Asistente actualizado.' : `${person.first_name} ${person.last_name} registrado.`);
      onSaved && onSaved();
      if (btn.hasAttribute('data-again')) {
        // Limpia el formulario y conserva la procedencia para capturar al siguiente rápidamente
        form.reset();
        ['#a-first', '#a-last', '#a-position'].forEach((s) => { m.$(s).value = ''; });
        m.$('#a-origin').value = v.organization || '';
        schoolTouched = false; typeTouched = false;
        m.$('#a-origin').dispatchEvent(new Event('input'));
        m.$('#a-first').focus();
      } else m.close();
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally { setBusy(btn, false); refreshIcons(); }
  }));
}
