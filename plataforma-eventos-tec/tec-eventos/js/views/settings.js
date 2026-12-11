// Configuración: perfil, contraseña, categorías y catálogos
import { state, isSuper, loadCatalogs, schoolName } from '../state.js';
import { sb } from '../supabase.js';
import { CONFIG } from '../config.js';
import { updateProfile, saveCategory, deleteCategory, ensureVenue, updateVenue, deleteVenue } from '../data.js';
import { esc, icon, refreshIcons, toast, errMsg, setBusy, modal, confirmDialog } from '../ui.js';
import { ROLES } from '../constants.js';

export async function render(el) {
  const p = state.profile;
  el.innerHTML = `
    <header class="page-header">
      <div><p class="eyebrow">Preferencias y catálogos</p><h1>Configuración</h1>
        <p class="lead">Administra tu cuenta${isSuper() ? ' y los catálogos de la plataforma' : ''}.</p></div>
    </header>

    <section class="form-section">
      <div class="form-section-intro"><h3>Mi perfil</h3><p>Tu rol y escuela solo pueden ser modificados por el superadministrador.</p></div>
      <form id="prof" class="fields">
        <div class="field full"><label for="p-name">Nombre completo</label><input class="input" id="p-name" value="${esc(p.full_name)}"></div>
        <div class="field"><label>Correo</label><input class="input" value="${esc(p.email)}" disabled></div>
        <div class="field"><label>Rol</label><input class="input" value="${esc(ROLES[p.role])}" disabled></div>
        <div class="field"><label>Escuela</label><input class="input" value="${esc(p.school_id ? schoolName(p.school_id) : 'Sin escuela asignada')}" disabled></div>
        <div class="field full"><div><button class="btn btn-primary" type="submit">${icon('save')} Guardar nombre</button></div></div>
      </form>
    </section>

    <section class="form-section">
      <div class="form-section-intro"><h3>Contraseña</h3><p>Usa al menos 8 caracteres. Al cambiarla, se mantiene tu sesión actual.</p></div>
      <form id="pw" class="fields" novalidate>
        <div class="field"><label for="pw1">Nueva contraseña</label><input class="input" id="pw1" type="password" autocomplete="new-password"></div>
        <div class="field"><label for="pw2">Confirmar contraseña</label><input class="input" id="pw2" type="password" autocomplete="new-password"></div>
        <div class="field full"><div><button class="btn" type="submit">${icon('key-round')} Cambiar contraseña</button></div></div>
      </form>
    </section>

    ${isSuper() ? `<section class="form-section">
      <div class="form-section-intro"><h3>Categorías de eventos</h3><p>Se usan para clasificar los eventos y para los colores del calendario.</p></div>
      <div><div id="cats"></div><button class="btn btn-sm" id="add-cat" style="margin-top:12px">${icon('plus')} Nueva categoría</button></div>
    </section>` : ''}

    ${isSuper() ? `<section class="form-section">
      <div class="form-section-intro"><h3>Lugares</h3><p>Aparecen como lista al crear un evento. Un lugar no puede apartarse dos veces a la misma hora.</p></div>
      <div><div id="venues"></div>
        <form id="add-venue" class="copy-row" style="margin-top:12px;max-width:520px"><input class="input" id="new-venue" placeholder="Nombre del nuevo lugar"><button class="btn" type="submit">${icon('plus')} Agregar</button></form></div>
    </section>` : ''}

    <section class="form-section">
      <div class="form-section-intro"><h3>Escuelas</h3><p>Catálogo institucional usado en eventos, asistentes y reportes.</p></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Siglas</th><th>Escuela</th></tr></thead>
        <tbody>${state.schools.map((s) => `<tr><td>${esc(s.code)}</td><td>${esc(s.name)}</td></tr>`).join('')}</tbody></table></div>
    </section>

    <section class="form-section">
      <div class="form-section-intro"><h3>Conexión</h3><p>Información técnica para soporte.</p></div>
      <dl class="dl"><dt>Servidor de datos</dt><dd>${esc(CONFIG.SUPABASE_URL)}</dd><dt>Sincronización</dt><dd>En tiempo real (Supabase Realtime)</dd></dl>
    </section>`;
  refreshIcons();

  el.querySelector('#prof').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button'); setBusy(btn, true);
    try { state.profile = await updateProfile(p.id, { full_name: el.querySelector('#p-name').value.trim() }); toast('Perfil actualizado.'); await loadCatalogs(); document.querySelector('.user-box strong').textContent = state.profile.full_name || state.profile.email; }
    catch (err) { toast(errMsg(err), 'error'); } finally { setBusy(btn, false); }
  });

  el.querySelector('#pw').addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = el.querySelector('#pw1').value; const b = el.querySelector('#pw2').value;
    if (a.length < 8) { toast('La contraseña debe tener al menos 8 caracteres.', 'warn'); return; }
    if (a !== b) { toast('Las contraseñas no coinciden.', 'warn'); return; }
    const btn = e.target.querySelector('button'); setBusy(btn, true);
    const { error } = await sb.auth.updateUser({ password: a });
    setBusy(btn, false);
    if (error) toast(errMsg(error), 'error'); else { toast('Contraseña actualizada.'); e.target.reset(); }
  });

  if (!isSuper()) return;
  const drawCats = () => {
    el.querySelector('#cats').innerHTML = `<div class="table-wrap"><table class="table"><thead><tr><th>Color</th><th>Categoría</th><th>Estado</th><th class="actions"></th></tr></thead><tbody>
      ${state.categories.map((c) => `<tr><td><i class="cat-dot" style="background:${esc(c.color)};width:18px;height:18px"></i></td><td>${esc(c.name)}</td>
        <td>${c.active ? 'Activa' : '<span class="muted">Inactiva</span>'}</td>
        <td class="actions"><button class="btn btn-sm btn-ghost" data-ec="${c.id}">${icon('pencil', 'icon-sm')} Editar</button>
          <button class="btn btn-sm btn-ghost btn-danger" data-dc="${c.id}" aria-label="Eliminar">${icon('trash-2', 'icon-sm')}</button></td></tr>`).join('')}
    </tbody></table></div>`;
    refreshIcons();
    el.querySelectorAll('[data-ec]').forEach((b) => b.onclick = () => catForm(state.categories.find((c) => c.id === Number(b.dataset.ec))));
    el.querySelectorAll('[data-dc]').forEach((b) => b.onclick = async () => {
      const c = state.categories.find((x) => x.id === Number(b.dataset.dc));
      if (!await confirmDialog({ title: 'Eliminar categoría', danger: true, confirmText: 'Eliminar', message: `Los eventos de “${esc(c.name)}” quedarán sin categoría. Si prefieres conservarla en eventos pasados, márcala como inactiva.` })) return;
      try { await deleteCategory(c.id); await loadCatalogs(); drawCats(); toast('Categoría eliminada.'); } catch (err) { toast(errMsg(err), 'error'); }
    });
  };
  function catForm(c = { name: '', color: '#0039A6', active: true }) {
    const m = modal({
      title: c.id ? 'Editar categoría' : 'Nueva categoría',
      body: `<div class="fields"><div class="field full"><label for="c-n">Nombre</label><input class="input" id="c-n" value="${esc(c.name)}"></div>
        <div class="field"><label for="c-c">Color</label><input class="input" type="color" id="c-c" value="${esc(c.color)}" style="padding:4px;height:44px"></div>
        ${c.id ? `<div class="field"><label class="check" style="margin-top:28px"><input type="checkbox" id="c-a" ${c.active ? 'checked' : ''}> Activa</label></div>` : ''}</div>`,
      footer: `<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>Guardar</button>`,
    });
    m.$('[data-ok]').onclick = async () => {
      const name = m.$('#c-n').value.trim(); if (!name) { toast('Escribe un nombre.', 'warn'); return; }
      try { await saveCategory({ id: c.id, name, color: m.$('#c-c').value, active: c.id ? m.$('#c-a').checked : true }); await loadCatalogs(); drawCats(); m.close(); toast('Categoría guardada.'); }
      catch (err) { toast(errMsg(err), 'error'); }
    };
  }
  el.querySelector('#add-cat').onclick = () => catForm();
  drawCats();

  const drawVenues = () => {
    el.querySelector('#venues').innerHTML = state.venues.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Lugar</th><th>Estado</th><th class="actions"></th></tr></thead><tbody>
      ${state.venues.map((v) => `<tr><td>${esc(v.name)}</td><td>${v.active ? 'En la lista' : '<span class="muted">Oculto</span>'}</td>
        <td class="actions"><button class="btn btn-sm btn-ghost" data-vt="${v.id}">${v.active ? 'Ocultar' : 'Mostrar'}</button>
        <button class="btn btn-sm btn-ghost btn-danger" data-vd="${v.id}" aria-label="Eliminar">${icon('trash-2', 'icon-sm')}</button></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="muted">Ejecuta en Supabase el script <code>sql/10_lugares_y_pase.sql</code> para activar la lista de lugares.</p>';
    refreshIcons();
    el.querySelectorAll('[data-vt]').forEach((b) => b.onclick = async () => {
      const v = state.venues.find((x) => x.id === Number(b.dataset.vt));
      try { await updateVenue(v.id, { active: !v.active }); await loadCatalogs(); drawVenues(); } catch (err) { toast(errMsg(err), 'error'); }
    });
    el.querySelectorAll('[data-vd]').forEach((b) => b.onclick = async () => {
      const v = state.venues.find((x) => x.id === Number(b.dataset.vd));
      if (!await confirmDialog({ title: 'Eliminar lugar', danger: true, confirmText: 'Eliminar', message: `Se quitará “${esc(v.name)}” de la lista. Los eventos que ya lo usan no cambian.` })) return;
      try { await deleteVenue(v.id); await loadCatalogs(); drawVenues(); toast('Lugar eliminado.'); } catch (err) { toast(errMsg(err), 'error'); }
    });
  };
  el.querySelector('#add-venue').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = el.querySelector('#new-venue').value.trim(); if (!name) return;
    try { await ensureVenue(name); await loadCatalogs(); drawVenues(); el.querySelector('#new-venue').value = ''; toast('Lugar agregado.'); } catch (err) { toast(errMsg(err), 'error'); }
  });
  drawVenues();
}
