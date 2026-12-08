// Asistente de importación de registros desde CSV o Excel
import { state } from '../../state.js';
import { importRows } from '../../data.js';
import { esc, icon, refreshIcons, options, toast, errMsg, isValidEmail, fmtNum, setBusy, confirmDialog } from '../../ui.js';
import { GUEST_TYPES, STANDARD_FIELDS } from '../../constants.js';
import { readFile, autoMap, buildRow, TARGETS } from '../../lib/importer.js';
import { exportCSV, exportXLSX } from '../../lib/exporter.js';

const EDITABLE = [['first_name', 'Nombre'], ['last_name', 'Apellidos'], ['email', 'Correo'], ['school_id', 'Escuela']];

// ctx: { event, regs, healthAllowed, reload, ui }
export function renderImport(box, ctx) {
  const { event, healthAllowed } = ctx;
  const custom = event.form_config?.custom || [];
  const st = { step: 1, file: null, headers: [], raw: [], mapping: {}, defaults: { school_id: '', guest_type: 'estudiante' }, mode: 'skip', overrides: {}, results: [], filter: 'errors', outcome: null };

  if (!event.allow_import || !event.registration_open) {
    box.innerHTML = `<div class="notice warn">${icon('lock')}<div>La importación está deshabilitada para este evento. Actívala en <a href="#/eventos/${event.id}/editar">Configuración de registro</a>.</div></div>`;
    refreshIcons(); return;
  }

  const stepsHTML = () => `<ol class="steps">${['Archivo', 'Relacionar columnas', 'Vista previa y corrección', 'Resultado']
    .map((s, i) => `<li class="${i + 1 === st.step ? 'active' : i + 1 < st.step ? 'done' : ''}">${s}</li>`).join('')}</ol>`;

  function draw() {
    ({ 1: step1, 2: step2, 3: step3, 4: step4 })[st.step]();
    refreshIcons();
  }

  // ---------------- Paso 1
  function step1() {
    box.innerHTML = `${stepsHTML()}
      <div class="grid-2">
        <div>
          <label class="dropzone" id="drop" tabindex="0">
            ${icon('upload-cloud')}<h3 style="font-size:1.25rem">Arrastra aquí tu archivo</h3>
            <p class="muted">o haz clic para seleccionarlo · CSV, XLSX o XLS · máximo 10 MB</p>
            <input type="file" id="file" accept=".csv,.txt,.xlsx,.xls" hidden>
          </label>
        </div>
        <div>
          <h3 style="font-size:1.125rem;margin-bottom:8px">Recomendaciones</h3>
          <ul style="padding-left:18px;color:var(--ink-2)">
            <li>La primera fila debe contener los encabezados de las columnas.</li>
            <li>Nombre, apellidos y correo son obligatorios para cada persona.</li>
            <li>La escuela puede escribirse completa o con sus siglas (EN, EHE, ECSG, EIC).</li>
            <li>Las alergias pueden separarse con comas: “Gluten, Soya”.</li>
            <li>Antes de guardar podrás revisar y corregir cada fila.</li>
          </ul>
          <button class="btn" id="tpl">${icon('file-spreadsheet')} Descargar plantilla de Excel</button>
        </div>
      </div>`;
    const input = box.querySelector('#file'); const drop = box.querySelector('#drop');
    input.onchange = () => input.files[0] && load(input.files[0]);
    drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); e.dataTransfer.files[0] && load(e.dataTransfer.files[0]); });
    box.querySelector('#tpl').onclick = template;
  }

  function template() {
    const std = event.form_config?.standard || {};
    const headers = ['Nombre', 'Apellidos', 'Correo electrónico',
      ...Object.entries(STANDARD_FIELDS).filter(([k]) => std[k]?.enabled !== false).map(([, l]) => l),
      'Escuela', 'Tipo de invitado', 'Estatus de registro', ...custom.map((c) => c.label)];
    if (event.food_enabled) headers.push('Requiere alimentos', 'Tipo de alimentación', ...(healthAllowed ? ['Alergias', 'Restricciones alimentarias'] : []));
    const example = { Nombre: 'Ana', Apellidos: 'García López', 'Correo electrónico': 'ana.garcia@tec.mx', Escuela: 'Escuela de Negocios', 'Tipo de invitado': 'Estudiante', 'Estatus de registro': 'Registrado', 'Requiere alimentos': 'Sí', 'Tipo de alimentación': 'Vegetariana', Alergias: 'Cacahuates', 'Restricciones alimentarias': '' };
    exportXLSX(`Plantilla_${event.name}`, [{ name: 'Asistentes', columns: headers.map((h) => ({ label: h, get: (r) => r[h] ?? '' })), rows: [example] }]);
  }

  async function load(file) {
    if (file.size > 10 * 1024 * 1024) { toast('El archivo supera 10 MB.', 'warn'); return; }
    try {
      const { headers, rows } = await readFile(file);
      if (!rows.length) { toast('El archivo no contiene filas con datos.', 'warn'); return; }
      Object.assign(st, { file, headers, raw: rows, mapping: autoMap(headers, custom), overrides: {}, step: 2 });
      if (!healthAllowed) for (const h in st.mapping) if (['allergies', 'restrictions'].includes(st.mapping[h])) st.mapping[h] = '';
      draw();
    } catch (e) { toast(`No se pudo leer el archivo: ${errMsg(e)}`, 'error', 7000); }
  }

  // ---------------- Paso 2
  function step2() {
    const targetOpts = [['', 'No importar'], ...TARGETS.filter((t) => healthAllowed || !t.sensitive).map((t) => [t.key, t.label + (t.required ? ' *' : '')]),
      ...custom.map((c) => [`custom:${c.key}`, `${c.label} (campo del evento)`])];
    box.innerHTML = `${stepsHTML()}
      <p class="muted">Archivo <strong>${esc(st.file.name)}</strong> · ${fmtNum(st.raw.length)} filas. Revisa cómo se relaciona cada columna con los campos de la plataforma. Detectamos automáticamente las que reconocimos.</p>
      <div class="grid-2" style="align-items:start">
        <div class="map-grid">
          <div class="field-label">Columna del archivo</div><span></span><div class="field-label">Campo en la plataforma</div>
          ${st.headers.map((h) => `
            <div class="src">${esc(h)}<small>Ej.: ${esc(st.raw.find((r) => r[h])?.[h] ?? '—')}</small></div>${icon('arrow-right', 'icon-sm')}
            <select class="input input-sm" data-map="${esc(h)}">${targetOpts.map(([k, l]) => `<option value="${k}" ${st.mapping[h] === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`).join('')}
        </div>
        <div class="panel">
          <h3 class="panel-title">Opciones de importación</h3>
          <div class="field"><label for="d-school">Escuela si la celda está vacía o no se reconoce</label>
            <select class="input" id="d-school">${options(state.schools, st.defaults.school_id, { placeholder: 'No asignar (marcar error si no se reconoce)' })}</select></div>
          <div class="field" style="margin-top:12px"><label for="d-type">Tipo de invitado si no viene en el archivo</label>
            <select class="input" id="d-type">${options(GUEST_TYPES, st.defaults.guest_type)}</select></div>
          <div class="field" style="margin-top:12px"><span class="field-label">Personas que ya están registradas en este evento</span>
            <label class="check"><input type="radio" name="mode" value="skip" ${st.mode === 'skip' ? 'checked' : ''}> Omitirlas (no modificar)</label>
            <label class="check"><input type="radio" name="mode" value="update" ${st.mode === 'update' ? 'checked' : ''}> Actualizar sus datos con los del archivo</label></div>
          ${!healthAllowed ? `<p class="hint" style="margin-top:12px">${icon('lock', 'icon-sm')} Sin autorización para importar alergias y restricciones.</p>` : ''}
        </div>
      </div>
      <div class="form-actions"><button class="btn" id="back">${icon('arrow-left')} Elegir otro archivo</button><button class="btn btn-primary" id="next">Continuar ${icon('arrow-right')}</button></div>`;
    box.querySelectorAll('[data-map]').forEach((s) => s.onchange = () => {
      const val = s.value;
      if (val) for (const h in st.mapping) if (st.mapping[h] === val && h !== s.dataset.map) { st.mapping[h] = ''; box.querySelector(`[data-map="${CSS.escape(h)}"]`).value = ''; }
      st.mapping[s.dataset.map] = val;
    });
    box.querySelector('#d-school').onchange = (e) => { st.defaults.school_id = e.target.value; };
    box.querySelector('#d-type').onchange = (e) => { st.defaults.guest_type = e.target.value; };
    box.querySelectorAll('[name=mode]').forEach((r) => r.onchange = () => { st.mode = r.value; });
    box.querySelector('#back').onclick = () => { st.step = 1; draw(); };
    box.querySelector('#next').onclick = () => {
      const m = Object.values(st.mapping);
      const hasName = (m.includes('first_name') && m.includes('last_name')) || m.includes('full_name');
      if (!hasName || !m.includes('email')) { toast('Relaciona al menos Nombre, Apellidos (o Nombre completo) y Correo electrónico.', 'warn', 6000); return; }
      validate(); st.filter = st.results.some((r) => !r.valid) ? 'errors' : 'all'; st.step = 3; draw();
    };
  }

  // ---------------- Validación
  function validate() {
    const existing = new Set(ctx.regs.map((r) => r.person?.email?.toLowerCase()));
    const opts = { mapping: st.mapping, defaults: st.defaults, customFields: custom, healthAllowed };
    const seen = new Map();
    st.results = st.raw.map((raw) => {
      const { data, errors } = buildRow(raw, opts);
      const ov = st.overrides[raw._row] || {};
      for (const [k, v] of Object.entries(ov)) {
        if (k === 'school_id') { if (v) { data.school_id = Number(v); delete errors.school; } }
        else { data[k] = k === 'email' ? v.trim().toLowerCase() : v.trim(); delete errors[k]; }
      }
      if (!data.first_name) errors.first_name = 'Falta el nombre';
      if (!data.last_name) errors.last_name = 'Faltan los apellidos';
      if (!isValidEmail(data.email)) errors.email = data.email ? 'Correo inválido' : 'Falta el correo';
      let dup = null;
      if (!errors.email) {
        if (seen.has(data.email)) { errors.email = `Duplicado en el archivo (fila ${seen.get(data.email)})`; dup = 'file'; }
        else { seen.set(data.email, raw._row); if (existing.has(data.email)) dup = 'event'; }
      }
      return { raw, data, errors, dup, valid: !Object.keys(errors).length };
    });
  }

  // ---------------- Paso 3
  function step3() {
    const R = st.results;
    const nErr = R.filter((r) => !r.valid).length;
    const nDup = R.filter((r) => r.valid && r.dup === 'event').length;
    const nNew = R.filter((r) => r.valid && !r.dup).length;
    const shown = R.filter((r) => st.filter === 'all' || (st.filter === 'errors' ? !r.valid : st.filter === 'dups' ? r.dup === 'event' && r.valid : r.valid && !r.dup));
    const toSend = R.filter((r) => r.valid && (r.dup !== 'event' || st.mode === 'update'));
    const cap = event.has_capacity_limit ? event.capacity - ctx.regs.filter((r) => r.status !== 'cancelo').length : null;

    box.innerHTML = `${stepsHTML()}
      <div class="summary-figs">
        <div><span class="muted">Filas en el archivo</span><strong>${fmtNum(R.length)}</strong></div>
        <div><span class="muted">Nuevas y válidas</span><strong style="color:var(--ok)">${fmtNum(nNew)}</strong></div>
        <div><span class="muted">Ya registradas</span><strong>${fmtNum(nDup)}</strong><span class="cell-sub">${st.mode === 'update' ? 'Se actualizarán' : 'Se omitirán'}</span></div>
        <div><span class="muted">Con errores</span><strong style="color:${nErr ? 'var(--danger)' : 'inherit'}">${fmtNum(nErr)}</strong><span class="cell-sub">No se importarán</span></div>
      </div>
      ${cap !== null && nNew > cap ? `<div class="notice warn">${icon('alert-triangle')}<div>El evento tiene <strong>${fmtNum(Math.max(cap, 0))}</strong> lugares disponibles. Las filas que excedan el cupo serán rechazadas.</div></div>` : ''}
      ${nErr ? `<div class="notice danger">${icon('alert-octagon')}<div>Corrige los campos marcados directamente en la tabla, o continúa para importar solo las filas válidas.</div></div>` : ''}
      <div class="tabs" style="margin-bottom:16px">
        ${[['errors', `Con errores (${nErr})`], ['new', `Nuevas (${nNew})`], ['dups', `Ya registradas (${nDup})`], ['all', `Todas (${R.length})`]]
          .map(([k, l]) => `<button class="${st.filter === k ? 'active' : ''}" data-f="${k}">${l}</button>`).join('')}
      </div>
      <div class="table-wrap" style="max-height:520px;overflow:auto"><table class="table preview-table">
        <thead><tr><th>Fila</th>${EDITABLE.map(([, l]) => `<th>${l}</th>`).join('')}<th>Tipo</th><th>Observaciones</th></tr></thead>
        <tbody>${shown.slice(0, 500).map((r) => `<tr>
          <td>${r.raw._row}</td>
          ${EDITABLE.map(([k]) => {
            const errKey = k === 'school_id' ? 'school' : k; const bad = r.errors[errKey];
            if (!bad) return `<td>${esc(k === 'school_id' ? (state.schools.find((s) => s.id === r.data.school_id)?.code ?? '—') : r.data[k])}</td>`;
            return `<td class="cell-error">${k === 'school_id'
              ? `<select class="input input-sm" data-ov="${r.raw._row}" data-k="${k}">${options(state.schools, '', { placeholder: 'Selecciona' })}</select>`
              : `<input data-ov="${r.raw._row}" data-k="${k}" value="${esc(r.data[k] ?? '')}" aria-label="${k}">`}</td>`;
          }).join('')}
          <td>${esc(GUEST_TYPES[r.data.guest_type])}</td>
          <td>${r.valid ? (r.dup === 'event' ? '<span class="badge plain">Ya registrada</span>' : '<span class="badge st-asistio">Lista</span>') : `<span style="color:var(--danger)">${esc(Object.values(r.errors).join(' · '))}</span>`}</td>
        </tr>`).join('') || `<tr><td colspan="7" class="muted">Sin filas en esta vista.</td></tr>`}</tbody></table></div>
      ${shown.length > 500 ? `<p class="hint">Se muestran las primeras 500 filas de esta vista.</p>` : ''}
      <div class="form-actions">
        <button class="btn" id="cancel">Cancelar importación</button>
        ${nErr ? `<button class="btn" id="err-csv">${icon('download')} Descargar errores</button>` : ''}
        <button class="btn" id="back">${icon('arrow-left')} Columnas</button>
        <button class="btn btn-primary" id="go" ${toSend.length ? '' : 'disabled'}>${icon('check')} Importar ${fmtNum(toSend.length)} registro${toSend.length === 1 ? '' : 's'}</button>
      </div>`;

    box.querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { st.filter = b.dataset.f; draw(); });
    box.querySelectorAll('[data-ov]').forEach((inp) => inp.addEventListener('change', () => {
      (st.overrides[inp.dataset.ov] ||= {})[inp.dataset.k] = inp.value;
      validate(); draw();
    }));
    box.querySelector('#cancel').onclick = async () => { if (await confirmDialog({ title: 'Cancelar importación', message: 'No se guardará ningún registro del archivo.', confirmText: 'Cancelar importación', danger: true })) { st.step = 1; draw(); } };
    box.querySelector('#back').onclick = () => { st.step = 2; draw(); };
    box.querySelector('#err-csv')?.addEventListener('click', () => exportCSV(`Errores_importacion_${event.name}`,
      [{ label: 'Fila', get: (r) => r.raw._row }, ...st.headers.map((h) => ({ label: h, get: (r) => r.raw[h] })), { label: 'Errores', get: (r) => Object.values(r.errors).join(' · ') }],
      R.filter((r) => !r.valid)));
    box.querySelector('#go').onclick = async (e) => {
      const btn = e.currentTarget; setBusy(btn, true, 'Importando…');
      try {
        const payload = toSend.map((r) => r.data);
        const res = await importRows(event.id, payload, st.mode, (done, total) => { btn.textContent = `Importando ${done} de ${total}…`; });
        st.outcome = { ...res, clientErrors: R.filter((r) => !r.valid), skippedDup: st.mode === 'skip' ? nDup : 0 };
        st.step = 4; draw();
        ctx.reload();
      } catch (err) { toast(errMsg(err), 'error', 8000); setBusy(btn, false); }
    };
  }

  // ---------------- Paso 4
  function step4() {
    const o = st.outcome;
    const rejected = [...o.clientErrors.map((r) => ({ row: r.raw._row, email: r.data.email, reason: Object.values(r.errors).join(' · ') })), ...o.rejected];
    box.innerHTML = `${stepsHTML()}
      <div class="notice ok">${icon('check-circle-2')}<div><p><strong>Importación terminada.</strong> Los registros ya están disponibles para todos los administradores autorizados.</p></div></div>
      <div class="summary-figs">
        <div><span class="muted">Importadas</span><strong style="color:var(--ok)">${fmtNum(o.inserted)}</strong></div>
        <div><span class="muted">Actualizadas</span><strong>${fmtNum(o.updated)}</strong></div>
        <div><span class="muted">Duplicadas omitidas</span><strong>${fmtNum(o.duplicates + o.skippedDup)}</strong></div>
        <div><span class="muted">Rechazadas</span><strong style="color:${rejected.length ? 'var(--danger)' : 'inherit'}">${fmtNum(rejected.length)}</strong></div>
      </div>
      ${rejected.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Fila</th><th>Correo</th><th>Motivo</th></tr></thead><tbody>
        ${rejected.slice(0, 200).map((r) => `<tr><td>${r.row}</td><td>${esc(r.email || '—')}</td><td>${esc(r.reason)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <div class="form-actions">
        ${rejected.length ? `<button class="btn" id="rej">${icon('download')} Descargar rechazados</button>` : ''}
        <button class="btn" id="again">${icon('upload')} Importar otro archivo</button>
        <a class="btn btn-primary" href="#/eventos/${event.id}/asistentes">Ver asistentes</a>
      </div>`;
    box.querySelector('#again').onclick = () => { st.step = 1; draw(); };
    box.querySelector('#rej')?.addEventListener('click', () => exportCSV(`Rechazados_${event.name}`,
      [{ label: 'Fila', get: (r) => r.row }, { label: 'Correo', get: (r) => r.email }, { label: 'Motivo', get: (r) => r.reason }], rejected));
  }

  draw();
}
