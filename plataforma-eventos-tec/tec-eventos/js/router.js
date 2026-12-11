// Enrutador por hash (#/ruta). Compatible con cualquier servidor estático.
const routes = [];
let cleanup = null;
let onChange = null;

export function route(pattern, loader, opts = {}) {
  const keys = [];
  const rx = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ pattern, rx, keys, loader, ...opts });
}

export const navigate = (path) => { if (location.hash !== `#${path}`) location.hash = path; else resolve(); };
export const currentPath = () => (location.hash.replace(/^#/, '').split('?')[0] || '/dashboard');
export const query = () => new URLSearchParams(location.hash.split('?')[1] || '');

export function setRouteListener(fn) { onChange = fn; }

export async function resolve() {
  const path = currentPath();
  let match = null; let params = {};
  for (const r of routes) {
    const m = path.match(r.rx);
    if (m) { match = r; r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); }); break; }
  }
  if (!match) { navigate('/dashboard'); return; }
  if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignorar */ } }
  cleanup = null;
  if (onChange) cleanup = await onChange(match, params);
}

window.addEventListener('hashchange', () => resolve());
