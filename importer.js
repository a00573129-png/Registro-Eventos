// Lectura, mapeo, normalización y validación de archivos CSV / Excel
import { isValidEmail } from '../ui.js';

export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Campos de destino en la plataforma y sinónimos para detección automática
export const TARGETS = [
  { key: 'first_name', label: 'Nombre', required: true, syn: ['nombre', 'nombres', 'first name', 'name', 'primer nombre'] },
  { key: 'last_name', label: 'Apellidos', required: true, syn: ['apellidos', 'apellido', 'last name', 'surname', 'apellido paterno', 'primer apellido'] },
  { key: 'last_name_2', label: 'Segundo apellido (se une a Apellidos)', syn: ['apellido materno', 'segundo apellido'] },
  { key: 'full_name', label: 'Nombre completo (se divide)', syn: ['nombre completo', 'full name', 'nombre y apellidos', 'participante', 'asistente'] },
  { key: 'email', label: 'Correo electrónico', required: true, syn: ['correo', 'email', 'e mail', 'correo electronico', 'mail', 'correo institucional'] },
  { key: 'phone', label: 'Teléfono', syn: ['telefono', 'tel', 'celular', 'phone', 'movil', 'whatsapp'] },
  { key: 'institutional_id', label: 'Matrícula / ID institucional', syn: ['matricula', 'id', 'nomina', 'numero de empleado', 'id institucional', 'student id'] },
  { key: 'school', label: 'Escuela', syn: ['escuela', 'school', 'division', 'escuela nacional'] },
  { key: 'program', label: 'Carrera o programa', syn: ['carrera', 'programa', 'programa academico', 'program', 'major'] },
  { key: 'organization', label: 'Empresa u organización', syn: ['empresa', 'organizacion', 'institucion', 'company', 'organization', 'dependencia'] },
  { key: 'position', label: 'Cargo o puesto', syn: ['cargo', 'puesto', 'position', 'job title', 'titulo'] },
  { key: 'guest_type', label: 'Tipo de invitado', syn: ['tipo de invitado', 'tipo', 'perfil', 'rol', 'tipo de asistente', 'categoria'] },
  { key: 'status', label: 'Estatus de registro', syn: ['estatus', 'status', 'estado', 'estatus de registro'] },
  { key: 'requires_food', label: 'Requiere alimentos', syn: ['requiere alimentos', 'alimentos', 'comida', 'requiere comida'] },
  { key: 'diet_type', label: 'Tipo de alimentación', syn: ['tipo de alimentacion', 'dieta', 'alimentacion', 'preferencia alimentaria'] },
  { key: 'allergies', label: 'Alergias', sensitive: true, syn: ['alergias', 'alergia', 'alergias alimentarias', 'allergies'] },
  { key: 'restrictions', label: 'Restricciones alimentarias', sensitive: true, syn: ['restricciones', 'restricciones alimentarias', 'no consume', 'alimentos que no consume'] },
];

export async function readFile(file) {
  const isCSV = /\.(csv|txt)$/i.test(file.name);
  const XLSX = window.XLSX;
  let wb;
  if (isCSV) {
    const text = await file.text();
    wb = XLSX.read(text, { type: 'string', raw: true });
  } else {
    wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  }
  const ws = wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, blankrows: false });
  const hIdx = aoa.findIndex((r) => r.filter((c) => String(c).trim() !== '').length >= 2);
  if (hIdx < 0) throw new Error('No se encontraron encabezados en el archivo.');
  const seen = {};
  const headers = aoa[hIdx].map((h, i) => {
    let name = String(h).trim() || `Columna ${i + 1}`;
    if (seen[name]) name = `${name} (${++seen[name]})`; else seen[name] = 1;
    return name;
  });
  const rows = aoa.slice(hIdx + 1)
    .map((r, i) => ({ _row: hIdx + i + 2, ...Object.fromEntries(headers.map((h, j) => [h, String(r[j] ?? '').trim()])) }))
    .filter((r) => headers.some((h) => r[h] !== ''));
  return { headers, rows, sheet: wb.SheetNames[0] };
}

// Mapeo automático encabezado -> campo
export function autoMap(headers, customFields = []) {
  const targets = [...TARGETS, ...customFields.map((f) => ({ key: `custom:${f.key}`, syn: [norm(f.label), norm(f.key)] }))];
  const used = new Set(); const map = {};
  for (const h of headers) {
    const n = norm(h);
    let best = null;
    for (const t of targets) {
      if (used.has(t.key)) continue;
      if (t.syn.includes(n)) { best = t.key; break; }
    }
    if (!best) {
      for (const t of targets) {
        if (used.has(t.key)) continue;
        if (t.syn.some((s) => s.length > 3 && (n.startsWith(s) || n.includes(` ${s}`)))) { best = t.key; break; }
      }
    }
    map[h] = best || '';
    if (best) used.add(best);
  }
  return map;
}

// ---------- Normalizadores ----------
export function toSchool(v) {
  const n = norm(v);
  if (!n) return null;
  if (/^en$|negocio/.test(n)) return 1;
  if (/^ehe$|humanidad|educacion/.test(n)) return 2;
  if (/^ecsg$|social|gobierno/.test(n)) return 3;
  if (/^eic$|ingenier|ciencias/.test(n)) return 4;
  if (/^ext$|extern|otra|otro|ninguna/.test(n)) return 5;
  return undefined; // no reconocida
}
export function toGuest(v) {
  const n = norm(v);
  if (!n) return null;
  if (/estudiant|alumn|student/.test(n)) return 'estudiante';
  if (/profesor|docente|maestr|faculty|catedratic/.test(n)) return 'profesor';
  if (/colaborador|staff|emplead|personal/.test(n)) return 'colaborador';
  if (/directiv|director|decan|rector|vicerrector/.test(n)) return 'directivo';
  if (/ponente|speaker|conferencist|panelista/.test(n)) return 'ponente';
  if (/extern|invitad|guest/.test(n)) return 'externo';
  return 'otro';
}
export function toStatus(v) {
  const n = norm(v);
  if (!n) return null;
  if (/^no asist|ausente|falto/.test(n)) return 'no_asistio';
  if (/asisti|presente|attended/.test(n)) return 'asistio';
  if (/confirm/.test(n)) return 'confirmado';
  if (/cancel/.test(n)) return 'cancelo';
  if (/pendient/.test(n)) return 'pendiente';
  if (/registr/.test(n)) return 'registrado';
  return undefined;
}
export function toDiet(v) {
  const n = norm(v);
  if (!n) return null;
  if (/vegetar/.test(n)) return 'vegetariana';
  if (/vegan/.test(n)) return 'vegana';
  if (/pesce|pesca|pescetar/.test(n)) return 'pescetariana';
  if (/omni|normal|regular|ninguna|sin restric|todo/.test(n)) return 'omnivora';
  return 'otra';
}
export function toBool(v) {
  const n = norm(v);
  if (!n) return null;
  if (/^(si|s|yes|y|true|verdadero|1|x)$/.test(n)) return true;
  if (/^(no|n|false|falso|0)$/.test(n)) return false;
  return undefined;
}
export const toList = (v) => String(v ?? '').split(/[,;/|]+/).map((s) => s.trim())
  .filter((s) => s && !/^(no|ninguna|ninguno|n a|na)$/i.test(norm(s)));

function splitFullName(full) {
  const parts = String(full).trim().split(/\s+/);
  if (parts.length <= 1) return [parts[0] || '', ''];
  if (parts.length === 2) return [parts[0], parts[1]];
  return [parts.slice(0, -2).join(' '), parts.slice(-2).join(' ')];
}

// Construye un registro listo para importar y su lista de errores
// opts: { mapping, defaults: { school_id, guest_type }, existing: Set(emails), customFields, healthAllowed }
export function buildRow(raw, { mapping, defaults = {}, customFields = [], healthAllowed = true }) {
  const get = (key) => { const h = Object.keys(mapping).find((k) => mapping[k] === key); return h ? raw[h] : ''; };
  const errors = {};
  const out = { _row: raw._row };

  let first = get('first_name'); let last = get('last_name');
  if ((!first || !last) && get('full_name')) {
    const [f, l] = splitFullName(get('full_name')); first ||= f; last ||= l;
  }
  if (get('last_name_2')) last = `${last} ${get('last_name_2')}`.trim();
  out.first_name = first; out.last_name = last;
  out.email = String(get('email') || '').trim().toLowerCase();

  for (const k of ['phone', 'institutional_id', 'program', 'organization', 'position']) {
    const v = get(k); if (v) out[k] = v;
  }

  if (!out.first_name) errors.first_name = 'Falta el nombre';
  if (!out.last_name) errors.last_name = 'Faltan los apellidos';
  if (!out.email) errors.email = 'Falta el correo';
  else if (!isValidEmail(out.email)) errors.email = 'Correo inválido';

  const schoolRaw = get('school');
  let school = toSchool(schoolRaw);
  if (school === undefined || school === null) school = defaults.school_id ? Number(defaults.school_id) : school;
  if (school === undefined) errors.school = `Escuela no reconocida: "${schoolRaw}"`;
  else if (school) out.school_id = school;

  const g = toGuest(get('guest_type')); out.guest_type = g || defaults.guest_type || 'estudiante';

  const stRaw = get('status'); const st = toStatus(stRaw);
  if (st === undefined) errors.status = `Estatus no reconocido: "${stRaw}"`; else if (st) out.status = st;

  const foodRaw = get('requires_food'); const food = toBool(foodRaw);
  if (food === undefined) errors.requires_food = `Valor no reconocido: "${foodRaw}"`; else if (food !== null) out.requires_food = food;
  const diet = toDiet(get('diet_type')); if (diet) { out.diet_type = diet; if (out.requires_food === undefined) out.requires_food = true; }

  if (healthAllowed) {
    const al = toList(get('allergies'));
    const rs = get('restrictions');
    const hasAllergyCol = Object.values(mapping).includes('allergies');
    const hasRestrCol = Object.values(mapping).includes('restrictions');
    if (hasAllergyCol) { out.allergies = al; out.has_allergies = al.length > 0; }
    if (hasRestrCol) { out.restrictions = toList(rs).length ? rs : null; out.has_restrictions = !!out.restrictions; }
  }

  const answers = {};
  for (const f of customFields) {
    const v = get(`custom:${f.key}`);
    if (v === '' || v === undefined) { if (f.required) errors[`custom:${f.key}`] = `Falta "${f.label}"`; continue; }
    if (f.type === 'checkbox') answers[f.key] = toBool(v) ?? false;
    else if (f.type === 'number') answers[f.key] = Number(v);
    else answers[f.key] = v;
  }
  if (Object.keys(answers).length) out.custom_answers = answers;

  return { data: out, errors };
}

// Valida todas las filas y marca duplicados (en archivo y ya registrados)
export function validateAll(rawRows, opts, existingEmails) {
  const seen = new Map();
  return rawRows.map((raw) => {
    const { data, errors } = buildRow(raw, opts);
    let dup = null;
    if (data.email && !errors.email) {
      if (seen.has(data.email)) { dup = 'file'; errors.email = `Duplicado en el archivo (fila ${seen.get(data.email)})`; }
      else seen.set(data.email, raw._row);
      if (!dup && existingEmails.has(data.email)) dup = 'event';
    }
    return { raw, data, errors, dup, valid: Object.keys(errors).length === 0 };
  });
}
