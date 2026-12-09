// Pestaña "Formulario público": enlace, QR y activación del registro en línea
import { sb } from '../../supabase.js';
import { esc, icon, refreshIcons, toast, errMsg } from '../../ui.js';
import { TEMPLATES } from '../../constants.js';

export const publicFormUrl = (event) =>
  `${location.origin}${location.pathname.replace(/[^/]*$/, '')}registro.html?f=${event.public_form_token}`;

export function renderPublicForm(box, ctx) {
  const { event } = ctx;
  if (!event.public_form_token) {
    box.innerHTML = `<div class="notice warn">${icon('alert-triangle')}<div>Para usar formularios públicos, ejecuta en Supabase el script <code>sql/07_formularios_publicos.sql</code> y recarga la página.</div></div>`;
    refreshIcons(); return;
  }
  const t = TEMPLATES[event.registration_template] || TEMPLATES.personalizado;
  const url = publicFormUrl(event);
  const fields = [...(t.fields ? t.fields.map(([, l]) => l) : ['Nombre', 'Apellidos', 'Puesto', 'Procedencia']),
    ...(event.form_config?.custom || []).map((c) => c.label)];
  const fromForm = ctx.regs.filter((r) => r.source === 'formulario').length;
  let qrSvg = '';
  if (window.qrcode && event.public_form_token) { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); qrSvg = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); }

  box.innerHTML = `
    <div class="detail-hero">
      <div>
        <label class="switch-row" style="border-top:1px solid var(--ink)"><span class="txt"><strong>Formulario público activo</strong>
          <span>Cualquier persona con el enlace puede registrarse. Los registros se agregan automáticamente a este evento.</span></span>
          <span class="switch"><input type="checkbox" id="pf-on" ${event.public_form_enabled ? 'checked' : ''}><span></span></span></label>
        <div id="pf-body" style="${event.public_form_enabled ? '' : 'opacity:.45;pointer-events:none'}">
          <div class="field" style="margin-top:24px"><label for="pf-url">Enlace para compartir</label>
            <div class="copy-row"><input class="input" id="pf-url" value="${esc(url)}" readonly>
              <button class="btn" id="pf-copy">${icon('copy')} Copiar</button>
              <a class="btn" href="${esc(url)}" target="_blank" rel="noopener">${icon('external-link')} Abrir</a></div></div>
          <dl class="dl" style="margin-top:24px">
            <dt>Tipo de registro</dt><dd>${esc(t.label)}</dd>
            <dt>Datos que se piden</dt><dd>${esc(fields.join(', '))}${event.food_enabled ? ', alimentación y alergias' : ''}</dd>
            <dt>Registros recibidos</dt><dd>${ctx.regs.length ? `${fromForm} por el formulario` : 'Aún no hay registros'}</dd>
            <dt>Cierre automático</dt><dd>${event.registration_deadline ? 'Al pasar la fecha límite de registro' : 'El día del evento'}${event.has_capacity_limit ? ', o al llenarse el cupo' : ''}</dd>
          </dl>
          <p class="hint" style="margin-top:12px">Para cambiar los datos que se piden, edita el evento y elige otro tipo de registro.</p>
        </div>
      </div>
      <aside style="${event.public_form_enabled ? '' : 'opacity:.45;pointer-events:none'}" id="pf-side">
        <p class="field-label">Código QR del formulario</p>
        <div style="border:1px solid var(--line);padding:12px;background:#fff">${qrSvg}</div>
        <button class="btn btn-block" id="pf-qr" style="margin-top:12px">${icon('download')} Descargar QR</button>
        <p class="hint" style="margin-top:8px">Ideal para carteles, presentaciones o invitaciones impresas.</p>
      </aside>
    </div>`;
  refreshIcons();

  box.querySelector('#pf-on').addEventListener('change', async (e) => {
    const on = e.target.checked;
    const { error } = await sb.from('events').update({ public_form_enabled: on }).eq('id', event.id);
    if (error) { toast(errMsg(error), 'error'); e.target.checked = !on; return; }
    event.public_form_enabled = on;
    toast(on ? 'Formulario público activado.' : 'Formulario público desactivado.');
    renderPublicForm(box, ctx);
  });
  box.querySelector('#pf-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(url); toast('Enlace copiado.'); }
    catch { box.querySelector('#pf-url').select(); document.execCommand('copy'); toast('Enlace copiado.'); }
  });
  box.querySelector('#pf-qr').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([qrSvg], { type: 'image/svg+xml' }));
    a.download = `QR_registro_${event.name.replace(/[^\w]+/g, '_')}.svg`; a.click();
  });
}
