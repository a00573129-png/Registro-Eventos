// Punto de entrada: sesión, estructura de la aplicación y rutas
import { sb, isConfigured } from './supabase.js';
import { CONFIG } from './config.js';
import { state, loadProfile, loadCatalogs, isSuper } from './state.js';
import { ROLES } from './constants.js';
import { esc, icon, refreshIcons, toast, errMsg, loadingHTML, confirmDialog } from './ui.js';
import { route, resolve, setRouteListener, currentPath } from './router.js';
import { renderLogin, renderSetPassword, renderInactive, renderNotConfigured, brandHTML } from './views/auth.js';

window.__appStarted = true;
const root = document.getElementById('app');

const NAV = [
  { path: '/dashboard', label: 'Dashboard', ic: 'layout-dashboard' },
  { path: '/eventos', label: 'Eventos', ic: 'calendar-range' },
  { path: '/calendario', label: 'Calendario', ic: 'calendar-days' },
  { path: '/registro', label: 'Registro de asistentes', ic: 'users' },
  { path: '/asistencia', label: 'Asistencia', ic: 'clipboard-check' },
  { path: '/administradores', label: 'Administradores', ic: 'shield-check', superOnly: true },
  { path: '/configuracion', label: 'Configuración', ic: 'settings' },
];

// Rutas: cada vista se carga bajo demanda
route('/dashboard', () => import('./views/dashboard.js'));
route('/eventos', () => import('./views/events.js'));
route('/eventos/nuevo', () => import('./views/event-form.js'));
route('/eventos/:id/editar', () => import('./views/event-form.js'));
route('/eventos/:id', () => import('./views/event-detail.js'));
route('/eventos/:id/:tab', () => import('./views/event-detail.js'));
route('/calendario', () => import('./views/calendar.js'));
route('/registro', () => import('./views/registry.js'));
route('/registro/:id', () => import('./views/registry.js'));
route('/asistencia', () => import('./views/attendance.js'));
route('/asistencia/:id', () => import('./views/attendance.js'));
route('/administradores', () => import('./views/admins.js'), { superOnly: true });
route('/configuracion', () => import('./views/settings.js'));

function renderShell() {
  const p = state.profile;
  root.innerHTML = `
    <div class="shell">
      <aside class="sidebar" id="sidebar">
        <div class="brand">${brandHTML()}<div class="brand-product">${esc(CONFIG.APP_NAME)}</div></div>
        <nav class="nav" aria-label="Navegación principal">
          ${NAV.filter((n) => !n.superOnly || isSuper()).map((n) =>
            `<a href="#${n.path}" data-path="${n.path}">${icon(n.ic)}<span>${n.label}</span></a>`).join('')}
        </nav>
        <div class="user-box">
          <div class="who"><strong>${esc(p.full_name || p.email)}</strong><span>${esc(ROLES[p.role])}</span></div>
          <button class="btn btn-ghost btn-icon" id="logout" title="Cerrar sesión" aria-label="Cerrar sesión">${icon('log-out')}</button>
        </div>
      </aside>
      <div class="scrim" id="scrim"></div>
      <div class="main">
        <header class="topbar">
          <button class="btn btn-ghost btn-icon" id="menu" aria-label="Abrir menú">${icon('menu')}</button>
          <div class="topbar-brand">${brandHTML()}</div>
          <span style="width:38px"></span>
        </header>
        <main class="content" id="view" tabindex="-1"></main>
      </div>
    </div>`;
  refreshIcons();
  root.querySelector('#logout').addEventListener('click', async () => {
    if (await confirmDialog({ title: 'Cerrar sesión', message: '¿Deseas salir de la plataforma?', confirmText: 'Cerrar sesión' })) {
      await sb.auth.signOut();
    }
  });
  root.querySelector('#menu').addEventListener('click', () => document.body.classList.toggle('nav-open'));
  root.querySelector('#scrim').addEventListener('click', () => document.body.classList.remove('nav-open'));
}

function highlightNav() {
  const path = currentPath();
  document.querySelectorAll('.nav a').forEach((a) => {
    const p = a.dataset.path;
    a.classList.toggle('active', path === p || path.startsWith(p + '/'));
  });
}

setRouteListener(async (match, params) => {
  const view = document.getElementById('view');
  if (!view) return null;
  document.body.classList.remove('nav-open');
  highlightNav();
  if (match.superOnly && !isSuper()) {
    view.innerHTML = `<div class="notice danger">${icon('lock')}<div>Esta sección es exclusiva del superadministrador.</div></div>`;
    refreshIcons(); return null;
  }
  view.innerHTML = loadingHTML();
  try {
    const mod = await match.loader();
    const res = await mod.render(view, params);
    refreshIcons();
    view.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    return res;
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="notice danger">${icon('alert-octagon')}<div><p><strong>No se pudo cargar esta sección.</strong></p><p>${esc(errMsg(e))}</p></div></div>`;
    refreshIcons();
    return null;
  }
});

// ---------------------------------------------------------------- Arranque
let booted = false;
const initialHash = window.__initialHash || '';
let flow = /type=invite/.test(initialHash) ? 'invite' : /type=recovery/.test(initialHash) ? 'recovery' : null;

let entering = false;
async function enterApp() {
  if (entering || booted) return;
  entering = true;
  flow = null;
  try {
    const profile = await loadProfile();
    if (!profile || !profile.active) { renderInactive(root); return; }
    await loadCatalogs();
    renderShell();
    if (!location.hash.startsWith('#/')) history.replaceState(null, '', location.pathname + '#/dashboard');
    booted = true;
    await resolve();
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="content"><div class="notice danger">${icon('alert-octagon')}<div><p><strong>No fue posible iniciar la plataforma.</strong></p><p>${esc(errMsg(e))}</p></div></div></div>`;
    refreshIcons();
  } finally {
    entering = false;
  }
}

async function boot() {
  if (!isConfigured) { renderNotConfigured(root); return; }

  if (/error_description=/.test(initialHash)) {
    const msg = decodeURIComponent((initialHash.match(/error_description=([^&]+)/) || [])[1] || '').replace(/\+/g, ' ');
    toast(/expired/i.test(msg) ? 'El enlace expiró. Solicita uno nuevo.' : msg, 'error', 8000);
    history.replaceState(null, '', location.pathname);
  }

  const { data: { session } } = await sb.auth.getSession();
  state.session = session;

  if (session && flow) {
    renderSetPassword(root, { invited: flow === 'invite', onDone: enterApp });
  } else if (session) {
    await enterApp();
  } else {
    renderLogin(root);
  }

  sb.auth.onAuthStateChange((event, s) => {
    state.session = s;
    if (event === 'SIGNED_OUT') { booted = false; state.profile = null; history.replaceState(null, '', location.pathname); renderLogin(root); }
    if (event === 'PASSWORD_RECOVERY') booted = false, renderSetPassword(root, { invited: false, onDone: enterApp });
    if (event === 'SIGNED_IN' && !booted && !flow) enterApp();
  });
}

boot();
