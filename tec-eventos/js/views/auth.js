// Vistas de acceso: inicio de sesión, recuperación, definición de contraseña
import { sb } from '../supabase.js';
import { CONFIG } from '../config.js';
import { esc, icon, refreshIcons, toast, errMsg, setBusy, isValidEmail } from '../ui.js';

const side = `
  <aside class="auth-side">
    <div>${brandHTML(true)}</div>
    <div>
      <h1>Plataforma institucional de eventos</h1>
      <div class="rule"></div>
      <p>Organiza eventos, administra registros y da seguimiento a la asistencia desde un solo lugar.</p>
    </div>
    <p style="font-size:.875rem;margin:0">${esc(CONFIG.INSTITUTION)} · Acceso exclusivo para personal autorizado</p>
  </aside>`;

export function brandHTML(onDark = false) {
  // Usa el logotipo si existe; si no, el nombre en tipografía serif
  return `<div class="brand-logo" data-logo>
      <img src="${esc(CONFIG.LOGO_URL)}" alt="${esc(CONFIG.INSTITUTION)}" style="${onDark ? 'filter:brightness(0) invert(1);' : ''}"
           onerror="var p=this.parentElement; this.remove(); p.querySelector('.brand-wordmark').hidden=false;">
      <div class="brand-wordmark" hidden>${esc(CONFIG.INSTITUTION)}</div>
    </div>`;
}

export function renderLogin(root) {
  root.innerHTML = `<div class="auth">${side}
    <main class="auth-form">
      <form id="login" novalidate>
        <div>
          <p class="eyebrow">${esc(CONFIG.APP_NAME)}</p>
          <h2>Iniciar sesión</h2>
          <p class="muted">Ingresa con tu correo institucional y tu contraseña.</p>
        </div>
        <div class="field"><label for="email">Correo institucional</label>
          <input class="input" id="email" name="email" type="email" autocomplete="username" required></div>
        <div class="field"><label for="password">Contraseña</label>
          <input class="input" id="password" name="password" type="password" autocomplete="current-password" required></div>
        <button class="btn btn-primary btn-block" type="submit">${icon('log-in')} Entrar</button>
        <button class="btn btn-ghost btn-block" type="button" id="forgot">¿Olvidaste tu contraseña?</button>
      </form>
    </main></div>`;
  refreshIcons();
  const form = root.querySelector('#login');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]');
    const email = form.email.value.trim(); const password = form.password.value;
    if (!isValidEmail(email) || !password) { toast('Escribe tu correo y contraseña.', 'warn'); return; }
    setBusy(btn, true);
    const { error } = await sb.auth.signInWithPassword({ email, password });
    setBusy(btn, false);
    if (error) toast(errMsg(error), 'error');
  });
  root.querySelector('#forgot').addEventListener('click', () => renderForgot(root));
}

function renderForgot(root) {
  root.innerHTML = `<div class="auth">${side}
    <main class="auth-form">
      <form id="forgot" novalidate>
        <div><p class="eyebrow">Recuperar acceso</p><h2>Restablecer contraseña</h2>
          <p class="muted">Te enviaremos un enlace seguro a tu correo para crear una nueva contraseña.</p></div>
        <div class="field"><label for="email">Correo institucional</label>
          <input class="input" id="email" name="email" type="email" required></div>
        <button class="btn btn-primary btn-block" type="submit">Enviar enlace</button>
        <button class="btn btn-ghost btn-block" type="button" id="back">${icon('arrow-left')} Volver</button>
      </form>
    </main></div>`;
  refreshIcons();
  const form = root.querySelector('#forgot');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = form.email.value.trim();
    if (!isValidEmail(email)) { toast('Escribe un correo válido.', 'warn'); return; }
    const btn = form.querySelector('[type=submit]'); setBusy(btn, true);
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}${location.pathname}` });
    setBusy(btn, false);
    if (error) toast(errMsg(error), 'error');
    else toast('Si el correo está registrado, recibirás un enlace en unos minutos.', 'ok', 7000);
  });
  root.querySelector('#back').addEventListener('click', () => renderLogin(root));
}

export function renderSetPassword(root, { invited = false, onDone }) {
  root.innerHTML = `<div class="auth">${side}
    <main class="auth-form">
      <form id="setpw" novalidate>
        <div><p class="eyebrow">${invited ? 'Bienvenida' : 'Recuperar acceso'}</p>
          <h2>${invited ? 'Crea tu contraseña' : 'Nueva contraseña'}</h2>
          <p class="muted">Usa al menos 8 caracteres. Combina letras, números y símbolos.</p></div>
        <div class="field"><label for="pw1">Contraseña</label>
          <input class="input" id="pw1" type="password" autocomplete="new-password" minlength="8" required></div>
        <div class="field"><label for="pw2">Confirmar contraseña</label>
          <input class="input" id="pw2" type="password" autocomplete="new-password" minlength="8" required></div>
        <button class="btn btn-primary btn-block" type="submit">Guardar contraseña</button>
      </form>
    </main></div>`;
  const form = root.querySelector('#setpw');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = form.pw1.value; const b = form.pw2.value;
    if (a.length < 8) { toast('La contraseña debe tener al menos 8 caracteres.', 'warn'); return; }
    if (a !== b) { toast('Las contraseñas no coinciden.', 'warn'); return; }
    const btn = form.querySelector('[type=submit]'); setBusy(btn, true);
    const { error } = await sb.auth.updateUser({ password: a });
    setBusy(btn, false);
    if (error) { toast(errMsg(error), 'error'); return; }
    toast('Contraseña guardada correctamente.');
    history.replaceState(null, '', location.pathname + '#/dashboard');
    onDone && onDone();
  });
}

export function renderInactive(root) {
  root.innerHTML = `<div class="auth">${side}
    <main class="auth-form"><div style="max-width:420px">
      <p class="eyebrow">Acceso pendiente</p><h2>Tu cuenta no está activa</h2>
      <p class="muted" style="margin-top:12px">Tu usuario existe, pero aún no tiene permisos asignados o fue desactivado.
      Solicita al superadministrador de la plataforma que active tu cuenta.</p>
      <button class="btn" id="out">${icon('log-out')} Cerrar sesión</button>
    </div></main></div>`;
  refreshIcons();
  root.querySelector('#out').addEventListener('click', () => sb.auth.signOut());
}

export function renderNotConfigured(root) {
  root.innerHTML = `<div class="content" style="max-width:760px;margin:0 auto">
    <div class="page-header"><div><p class="eyebrow">Configuración inicial</p><h1>Conecta la plataforma con Supabase</h1></div></div>
    <div class="notice warn">${icon('alert-triangle')}<div><p><strong>Falta configurar la conexión con la base de datos.</strong></p>
    <p>Abre el archivo <code>js/config.js</code> y escribe la URL y la clave pública (anon) de tu proyecto de Supabase.
    Las instrucciones paso a paso están en <code>docs/02-configurar-supabase.md</code>.</p></div></div>
  </div>`;
  refreshIcons();
}
