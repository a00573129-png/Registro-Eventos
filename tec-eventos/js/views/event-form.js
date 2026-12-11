// Formulario para crear y editar eventos
import { state, isSuper, me, canManage, loadCatalogs } from '../state.js';
import { getEvent, saveEvent, uploadEventImage, imageUrl, setEventAdmins, saveCategory, ensureVenue } from '../data.js';
import { esc, icon, refreshIcons, options, toast, errMsg, setBusy, readForm, validateRequired, emptyHTML } from '../ui.js';
import { MODALITIES, STANDARD_FIELDS, DEFAULT_FORM_CONFIG, CUSTOM_FIELD_TYPES, ROLES, TEMPLATES } from '../constants.js';
import { navigate } from '../router.js';

const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'campo';

const sw = (name, label, help, checked) => `
  <label class="switch-row"><span class="txt"><strong>${label}</strong><span>${help}</span></span>
    <span class="switch"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}><span></span></span></label>`;

export async function render(el, params) {
  const editing = !!params.id;
  let ev = {
    modality: 'presencial', registration_open: true, allow_manual: true, allow_import: true,
    requires_confirmation: false, food_enabled: false, has_capacity_limit: false,
    school_id: state.profile.school_id, form_config: structuredClone(DEFAULT_FORM_CONFIG),
  };
  let admins = [];
  if (editing) {
    const res = await getEvent(params.id);
    if (!res) { el.innerHTML = emptyHTML({ ic: 'calendar-x', title: 'Evento no encontrado', text: 'Es posible que haya sido eliminado.' }); return; }
    if (!canManage(res.event, res.admins)) { el.innerHTML = `<div class="notice danger">${icon('lock')}<div>No tienes permiso para editar este evento.</div></div>`; return; }
    ev = res.event; admins = res.admins;
  }
  const fc = { ...structuredClone(DEFAULT_FORM_CONFIG), ...(ev.form_config || {}) };
  fc.standard = { ...DEFAULT_FORM_CONFIG.standard, ...(fc.standard || {}) };
  let custom = [...(fc.custom || [])];
  const canAssign = isSuper() || !editing || ev.created_by === me();
  let assigned = admins.map((a) => ({ user_id: a.user_id, can_view_sensitive: a.can_view_sensitive }));
  let imageFile = null; let removeImage = false;

  el.innerHTML = `
    ${!state.schools.length ? `<div class="notice danger">${icon('alert-octagon')}<div><p><strong>Faltan los catálogos de escuelas.</strong> Ejecuta en Supabase el script <code>sql/06_ajustes_registro_simple.sql</code> y recarga la página.</p></div></div>` : ''}
    <header class="page-header">
      <div><p class="eyebrow">${editing ? 'Editar evento' : 'Nuevo evento'}</p><h1>${editing ? esc(ev.name) : 'Crear evento'}</h1>
        <p class="lead">Completa la información por secciones. Los campos marcados con <span style="color:var(--danger)">*</span> son obligatorios.</p></div>
      <div class="page-actions"><a class="btn" href="${editing ? `#/eventos/${ev.id}` : '#/eventos'}">Cancelar</a></div>
    </header>

    <form id="ev-form" novalidate>
      <section class="form-section">
        <div class="form-section-intro"><h3>Información general</h3><p>Datos que identifican al evento en el calendario y en los reportes.</p></div>
        <div class="fields">
          <div class="field full"><label for="name">Nombre del evento<span class="req">*</span></label>
            <input class="input" id="name" name="name" required maxlength="200" value="${esc(ev.name)}"><span class="error-text">Escribe el nombre del evento.</span></div>
          <div class="field full"><label for="description">Descripción</label>
            <textarea class="input" id="description" name="description" rows="4">${esc(ev.description)}</textarea></div>
          <div class="field"><label for="category_name">Categoría o tipo de evento</label>
            <input class="input" id="category_name" name="category_name" list="cat-list" autocomplete="off" placeholder="Elige o escribe una nueva" value="${esc(state.categories.find((c) => c.id === ev.category_id)?.name || '')}">
            <datalist id="cat-list">${state.categories.filter((c) => c.active).map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist>
            <span class="hint">Si escribes una categoría nueva, se crea al guardar.</span></div>
          <div class="field"><label for="school_id">Escuela o departamento organizador<span class="req">*</span></label>
            <select class="input" id="school_id" name="school_id" required>${options(state.schools, ev.school_id, { placeholder: 'Selecciona' })}</select><span class="error-text">Selecciona la escuela organizadora.</span></div>
          <div class="field full"><label for="organizer_name">Organizador responsable</label>
            <input class="input" id="organizer_name" name="organizer_name" value="${esc(ev.organizer_name)}" placeholder="Nombre de la persona o área responsable"></div>
          <div class="field full"><span class="field-label">Imagen o fotografía (opcional)</span>
            <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
              <img id="img-prev" alt="" style="width:180px;aspect-ratio:4/3;object-fit:cover;border:1px solid var(--line);${ev.image_path ? '' : 'display:none'}" src="${esc(imageUrl(ev.image_path) || '')}">
              <label class="btn">${icon('image-plus')} Seleccionar imagen<input type="file" id="image" accept="image/jpeg,image/png,image/webp" hidden></label>
              <button type="button" class="btn btn-ghost" id="img-remove" style="${ev.image_path ? '' : 'display:none'}">Quitar imagen</button>
            </div><span class="hint">JPG, PNG o WebP. Máximo 5 MB.</span></div>
        </div>
      </section>

      <section class="form-section">
        <div class="form-section-intro"><h3>Información logística</h3><p>Fecha, horario, sede y capacidad.</p></div>
        <div class="fields fields-3">
          <div class="field"><label for="event_date">Fecha<span class="req">*</span></label>
            <input class="input" type="date" id="event_date" name="event_date" required value="${esc(ev.event_date)}"><span class="error-text">Indica la fecha.</span></div>
          <div class="field"><label for="start_time">Hora de inicio<span class="req">*</span></label>
            <input class="input" type="time" id="start_time" name="start_time" required value="${esc((ev.start_time || '').slice(0, 5))}"><span class="error-text">Indica la hora de inicio.</span></div>
          <div class="field"><label for="end_time">Hora de finalización</label>
            <input class="input" type="time" id="end_time" name="end_time" value="${esc((ev.end_time || '').slice(0, 5))}"><span class="error-text">Debe ser posterior a la hora de inicio.</span></div>
          <div class="field"><label for="modality">Modalidad<span class="req">*</span></label>
            <select class="input" id="modality" name="modality" required>${options(MODALITIES, ev.modality)}</select></div>
          <div class="field" style="grid-column: span 2"><label for="venue">Lugar o sede</label>
            <input class="input" id="venue" name="venue" list="venue-list" autocomplete="off" value="${esc(ev.venue)}" placeholder="Elige de la lista o escribe un lugar nuevo">
            <datalist id="venue-list">${state.venues.filter((v) => v.active).map((v) => `<option value="${esc(v.name)}">`).join('')}</datalist>
            <span class="hint">Un lugar no puede apartarse dos veces a la misma hora. Los lugares nuevos se agregan a la lista.</span></div>
          <div class="field full"><label for="address">Dirección o ubicación</label>
            <input class="input" id="address" name="address" value="${esc(ev.address)}"></div>
          <div class="field full" id="virtual-wrap"><label for="virtual_url">Enlace de la sesión virtual</label>
            <input class="input" type="url" id="virtual_url" name="virtual_url" value="${esc(ev.virtual_url)}" placeholder="https://"></div>
          <div class="field full">${sw('has_capacity_limit', 'Cupo limitado', 'Impide registrar más personas que la capacidad máxima.', ev.has_capacity_limit)}</div>
          <div class="field" id="cap-wrap"><label for="capacity">Capacidad máxima de asistentes<span class="req">*</span></label>
            <input class="input" type="number" min="1" step="1" id="capacity" name="capacity" value="${esc(ev.capacity)}"><span class="error-text">Indica la capacidad.</span></div>
        </div>
      </section>

      <section class="form-section">
        <div class="form-section-intro"><h3>Información adicional</h3><p>Indicaciones, materiales y datos de contacto. Las observaciones internas solo las ven los administradores.</p></div>
        <div class="fields">
          <div class="field"><label for="special_requirements">Requerimientos especiales</label><textarea class="input" id="special_requirements" name="special_requirements">${esc(ev.special_requirements)}</textarea></div>
          <div class="field"><label for="materials">Materiales necesarios</label><textarea class="input" id="materials" name="materials">${esc(ev.materials)}</textarea></div>
          <div class="field full"><label for="attendee_instructions">Indicaciones para los asistentes</label><textarea class="input" id="attendee_instructions" name="attendee_instructions">${esc(ev.attendee_instructions)}</textarea></div>
          <div class="field"><label for="registration_deadline">Fecha límite de registro</label><input class="input" type="date" id="registration_deadline" name="registration_deadline" value="${esc(ev.registration_deadline)}"></div>
          <div class="field"><label for="contact_info">Información de contacto</label><input class="input" id="contact_info" name="contact_info" value="${esc(ev.contact_info)}" placeholder="Correo o teléfono"></div>
          <div class="field full"><label for="internal_notes">Observaciones internas</label><textarea class="input" id="internal_notes" name="internal_notes">${esc(ev.internal_notes)}</textarea></div>
        </div>
      </section>

      <section class="form-section">
        <div class="form-section-intro"><h3>Tipo de registro</h3><p>Elige qué datos se pedirán a cada asistente. Define el formulario de captura y el formulario público de inscripción.</p></div>
        <div>
          <div class="tpl-grid" role="radiogroup" aria-label="Tipo de registro">
            ${Object.entries(TEMPLATES).map(([k, t]) => `
              <label class="tpl-card">
                <input type="radio" name="registration_template" value="${k}" ${(ev.registration_template || 'personalizado') === k ? 'checked' : ''}>
                <span class="tpl-body">
                  <strong>${esc(t.label)}</strong>
                  <span class="tpl-desc">${esc(t.desc)}</span>
                  ${t.fields ? `<span class="tpl-fields">${t.fields.map(([, l]) => esc(l)).join(' · ')}${t.food ? ' · <b>Alimentos</b>' : ''}</span>` : ''}
                </span>
              </label>`).join('')}
          </div>
          <div style="margin-top:16px">${sw('public_form_enabled', 'Formulario público de inscripción', 'Genera un enlace para que las personas se registren solas. Quedan agregadas automáticamente a este evento.', ev.public_form_enabled)}</div>
        </div>
      </section>

      <section class="form-section">
        <div class="form-section-intro"><h3>Configuración de registro</h3><p>Define cómo se registran las personas en este evento.</p></div>
        <div>
          ${sw('registration_open', 'Registros habilitados', 'Permite agregar nuevos asistentes.', ev.registration_open)}
          ${sw('allow_manual', 'Permitir registros manuales', 'Captura individual desde la plataforma.', ev.allow_manual)}
          ${sw('allow_import', 'Permitir importar CSV o Excel', 'Carga masiva desde archivo.', ev.allow_import)}
          ${sw('requires_confirmation', 'Requiere confirmación de asistencia', 'Los nuevos registros inician como "Pendiente de confirmación".', ev.requires_confirmation)}
          ${sw('food_enabled', 'Habilitar sección de alimentos', 'Agrega preferencias, alergias y restricciones alimentarias al registro.', ev.food_enabled)}
        </div>
      </section>

      <section class="form-section">
        <div class="form-section-intro"><h3>Campos del formulario de asistentes</h3><p>Nombre, apellidos, puesto y procedencia siempre aparecen. Activa los campos adicionales que quieras pedir y agrega campos propios del evento. Los marcados como obligatorios se muestran arriba en el formulario; el resto queda en “Más datos”.</p></div>
        <div>
          <div class="table-wrap"><table class="table"><thead><tr><th>Campo</th><th>Mostrar</th><th>Obligatorio</th></tr></thead><tbody>
            ${Object.entries(STANDARD_FIELDS).map(([k, label]) => `<tr><td>${esc(label)}</td>
              <td><input type="checkbox" data-std="${k}" data-prop="enabled" ${fc.standard[k]?.enabled ? 'checked' : ''} aria-label="Mostrar ${esc(label)}"></td>
              <td><input type="checkbox" data-std="${k}" data-prop="required" ${fc.standard[k]?.required ? 'checked' : ''} aria-label="${esc(label)} obligatorio"></td></tr>`).join('')}
          </tbody></table></div>
          <h4 style="margin:24px 0 8px">Campos personalizados</h4>
          <div id="custom-list"></div>
          <button type="button" class="btn btn-sm" id="add-custom">${icon('plus')} Agregar campo</button>
        </div>
      </section>

      ${canAssign ? `<section class="form-section">
        <div class="form-section-intro"><h3>Administradores del evento</h3><p>Personas que podrán gestionar asistentes, importar y consultar reportes de este evento, además de quien lo crea. Desmarca "Datos sensibles" para ocultarles alergias y restricciones.</p></div>
        <div><div class="table-wrap"><table class="table"><thead><tr><th class="col-check"></th><th>Administrador</th><th>Rol</th><th>Datos sensibles</th></tr></thead><tbody>
          ${state.staff.filter((s) => s.active && s.id !== (ev.created_by || me())).map((s) => {
            const a = assigned.find((x) => x.user_id === s.id);
            return `<tr><td><input type="checkbox" data-assign="${s.id}" ${a ? 'checked' : ''} aria-label="Asignar ${esc(s.full_name || s.email)}"></td>
              <td><div class="cell-main">${esc(s.full_name || '—')}</div><div class="cell-sub">${esc(s.email)}</div></td>
              <td>${esc(ROLES[s.role])}</td>
              <td><input type="checkbox" data-sens="${s.id}" ${!a || a.can_view_sensitive ? 'checked' : ''} aria-label="Datos sensibles"></td></tr>`;
          }).join('') || `<tr><td colspan="4" class="muted">No hay otros administradores activos.</td></tr>`}
        </tbody></table></div></div>
      </section>` : ''}

      <div class="form-actions">
        <a class="btn" href="${editing ? `#/eventos/${ev.id}` : '#/eventos'}">Cancelar</a>
        <button class="btn btn-primary" type="submit">${icon('save')} ${editing ? 'Guardar cambios' : 'Crear evento'}</button>
      </div>
    </form>`;
  refreshIcons();

  const form = el.querySelector('#ev-form');
  const $ = (s) => el.querySelector(s);

  const syncVisibility = () => {
    $('#cap-wrap').style.display = form.has_capacity_limit.checked ? '' : 'none';
    $('#capacity').required = form.has_capacity_limit.checked;
    $('#virtual-wrap').style.display = form.modality.value === 'presencial' ? 'none' : '';
  };
  form.has_capacity_limit.addEventListener('change', syncVisibility);
  form.modality.addEventListener('change', syncVisibility);
  syncVisibility();

  // Imagen
  $('#image').addEventListener('change', (e) => {
    const file = e.target.files[0]; if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast('La imagen supera 5 MB.', 'warn'); e.target.value = ''; return; }
    imageFile = file; removeImage = false;
    const img = $('#img-prev'); img.src = URL.createObjectURL(file); img.style.display = '';
    $('#img-remove').style.display = '';
  });
  $('#img-remove').addEventListener('click', () => {
    imageFile = null; removeImage = true; $('#img-prev').style.display = 'none'; $('#img-remove').style.display = 'none'; $('#image').value = '';
  });

  // Campos personalizados
  function drawCustom() {
    const box = $('#custom-list');
    if (!custom.length) { box.innerHTML = '<p class="muted">Sin campos personalizados.</p>'; return; }
    box.innerHTML = custom.map((c, i) => `
      <div class="panel" style="margin-bottom:12px" data-i="${i}">
        <div class="fields fields-3">
          <div class="field"><label>Etiqueta</label><input class="input input-sm" data-c="label" value="${esc(c.label)}" placeholder="Ej. Talla de playera"></div>
          <div class="field"><label>Tipo</label><select class="input input-sm" data-c="type">${options(CUSTOM_FIELD_TYPES, c.type)}</select></div>
          <div class="field" style="justify-content:flex-end"><label class="check"><input type="checkbox" data-c="required" ${c.required ? 'checked' : ''}> Obligatorio</label></div>
          <div class="field full" style="${c.type === 'select' ? '' : 'display:none'}"><label>Opciones (separadas por coma)</label><input class="input input-sm" data-c="options" value="${esc((c.options || []).join(', '))}"></div>
        </div>
        <div style="text-align:right"><button type="button" class="btn btn-sm btn-ghost btn-danger" data-rm="${i}">${icon('trash-2', 'icon-sm')} Quitar</button></div>
      </div>`).join('');
    refreshIcons();
    box.querySelectorAll('[data-i]').forEach((row) => {
      const i = Number(row.dataset.i);
      row.querySelectorAll('[data-c]').forEach((inp) => inp.addEventListener('input', () => {
        const k = inp.dataset.c;
        if (k === 'required') custom[i].required = inp.checked;
        else if (k === 'options') custom[i].options = inp.value.split(',').map((s) => s.trim()).filter(Boolean);
        else custom[i][k] = inp.value;
        if (k === 'type') drawCustom();
      }));
    });
    box.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { custom.splice(Number(b.dataset.rm), 1); drawCustom(); }));
  }
  // Tipo de registro: ajusta alimentos y oculta la tabla de campos cuando el tipo ya los define
  const fieldsTable = el.querySelector('[data-std]')?.closest('.table-wrap');
  const syncTemplate = (fromUser) => {
    const key = form.querySelector('[name=registration_template]:checked')?.value || 'personalizado';
    const t = TEMPLATES[key];
    if (fieldsTable) fieldsTable.style.display = t.fields ? 'none' : '';
    let note = el.querySelector('#tpl-note');
    if (!note && fieldsTable) { note = document.createElement('p'); note.id = 'tpl-note'; note.className = 'notice'; fieldsTable.before(note); }
    if (note) { note.style.display = t.fields ? '' : 'none'; note.textContent = t.fields ? `Campos definidos por “${t.label}”: ${t.fields.map(([, l]) => l).join(', ')}. Puedes agregar campos propios abajo.` : ''; }
    if (fromUser && t.food !== null) form.food_enabled.checked = t.food;
  };
  form.querySelectorAll('[name=registration_template]').forEach((r) => r.addEventListener('change', () => syncTemplate(true)));
  syncTemplate(false);

  $('#add-custom').addEventListener('click', () => { custom.push({ key: '', label: '', type: 'text', required: false, options: [] }); drawCustom(); });
  drawCustom();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateRequired(form)) { toast('Revisa los campos obligatorios.', 'warn'); return; }
    const v = readForm(form);
    if (v.end_time && v.end_time <= v.start_time) {
      $('#end_time').closest('.field').classList.add('has-error'); $('#end_time').focus();
      toast('La hora de finalización debe ser posterior a la de inicio.', 'warn'); return;
    }
    if (v.registration_deadline && v.registration_deadline > v.event_date) {
      toast('La fecha límite de registro es posterior a la fecha del evento.', 'warn'); return;
    }
    const cleaned = [];
    const keys = new Set();
    for (const c of custom) {
      if (!c.label?.trim()) { toast('Cada campo personalizado necesita una etiqueta.', 'warn'); return; }
      if (c.type === 'select' && !(c.options || []).length) { toast(`Agrega opciones al campo "${c.label}".`, 'warn'); return; }
      let key = c.key || slug(c.label); while (keys.has(key)) key += '_2'; keys.add(key);
      cleaned.push({ key, label: c.label.trim(), type: c.type, required: !!c.required, options: c.type === 'select' ? c.options : [] });
    }
    const standard = {};
    el.querySelectorAll('[data-std]').forEach((cb) => {
      (standard[cb.dataset.std] ||= { enabled: false, required: false })[cb.dataset.prop] = cb.checked;
    });
    for (const k in standard) if (standard[k].required) standard[k].enabled = true;

    const template = v.registration_template || 'personalizado';
    const tdef = TEMPLATES[template];
    let labels = {}; let publicRequired;
    if (tdef.fields) {
      // El tipo de registro define qué campos estándar se piden y cuáles son obligatorios
      const keys = tdef.fields.map(([k]) => k);
      for (const k of Object.keys(STANDARD_FIELDS)) standard[k] = { enabled: keys.includes(k), required: keys.includes(k) };
      labels = Object.fromEntries(tdef.fields);
      publicRequired = keys;
    } else {
      publicRequired = ['first_name', 'last_name', ...Object.keys(standard).filter((k) => standard[k].required)];
    }

    const payload = {
      name: v.name, description: v.description, category_id: null,
      organizer_name: v.organizer_name, school_id: Number(v.school_id),
      event_date: v.event_date, start_time: v.start_time, end_time: v.end_time, venue: v.venue, address: v.address,
      modality: v.modality, virtual_url: v.modality === 'presencial' ? null : v.virtual_url,
      has_capacity_limit: v.has_capacity_limit, capacity: v.has_capacity_limit ? Number(v.capacity) : null,
      special_requirements: v.special_requirements, materials: v.materials, attendee_instructions: v.attendee_instructions,
      registration_deadline: v.registration_deadline, contact_info: v.contact_info, internal_notes: v.internal_notes,
      registration_open: v.registration_open, allow_manual: v.allow_manual, allow_import: v.allow_import,
      requires_confirmation: v.requires_confirmation, food_enabled: v.food_enabled,
      form_config: { standard, custom: cleaned, labels, public_required: publicRequired, template },
      registration_template: template, public_form_enabled: v.public_form_enabled,
    };

    const btn = form.querySelector('[type=submit]'); setBusy(btn, true);
    try {
      // Categoría: se usa la existente o se crea una nueva con el texto escrito
      if (v.category_name) {
        const found = state.categories.find((c) => c.name.trim().toLowerCase() === v.category_name.trim().toLowerCase());
        payload.category_id = found ? found.id : (await saveCategory({ name: v.category_name.trim(), color: '#0039A6' })).id;
        if (!found) await loadCatalogs();
      }
      if (imageFile) payload.image_path = await uploadEventImage(imageFile);
      else if (removeImage) payload.image_path = null;
      const saved = await saveEvent(payload, editing ? ev.id : null);
      // Lugar nuevo: se agrega al catálogo para que aparezca en la lista
      if (payload.venue && payload.modality !== 'virtual' && !state.venues.some((x) => x.name.trim().toLowerCase() === payload.venue.trim().toLowerCase())) {
        try { await ensureVenue(payload.venue); await loadCatalogs(); } catch { /* el evento ya se guardó */ }
      }
      if (canAssign) {
        const list = [];
        el.querySelectorAll('[data-assign]').forEach((cb) => {
          if (cb.checked) list.push({ user_id: cb.dataset.assign, can_view_sensitive: el.querySelector(`[data-sens="${cb.dataset.assign}"]`).checked });
        });
        await setEventAdmins(saved.id, list, editing ? admins : []);
      }
      toast(editing ? 'Cambios guardados.' : 'Evento creado correctamente.');
      navigate(`/eventos/${saved.id}`);
    } catch (err) {
      const msg = errMsg(err);
      if (/ya está apartado/.test(msg)) { $('#venue').closest('.field').classList.add('has-error'); $('#venue').focus(); }
      toast(msg, 'error', 10000);
    } finally { setBusy(btn, false); }
  });
}
