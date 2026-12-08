// Reportes por evento: columnas de exportación y reportes compuestos
import { schoolName, staffName, state, attendeeSchools } from '../../state.js';
import { GUEST_TYPES, STATUS, DIETS, MODALITIES } from '../../constants.js';
import { fmtDate, fmtTime, fmtDateTime, pct } from '../../ui.js';
import { exportCSV, exportXLSX, exportPDF } from '../../lib/exporter.js';

export function attendeeColumns(event, { sensitive = false, contact = true } = {}) {
  const fc = event.form_config || {};
  const cols = [
    { label: 'Nombre', get: (r) => r.person?.first_name },
    { label: 'Apellidos', get: (r) => r.person?.last_name },
  ];
  if (contact) cols.push({ label: 'Correo electrónico', get: (r) => r.person?.email }, { label: 'Teléfono', get: (r) => r.person?.phone });
  cols.push(
    { label: 'Puesto', get: (r) => r.person?.position },
    { label: 'Procedencia', get: (r) => r.person?.organization },
    { label: 'Clasificación por escuela', get: (r) => (r.person?.school_id ? schoolName(r.person.school_id) : '') },
    { label: 'Matrícula / ID', get: (r) => r.person?.institutional_id },
    { label: 'Carrera o programa', get: (r) => r.person?.program },
    { label: 'Tipo de invitado', get: (r) => GUEST_TYPES[r.guest_type] },
    { label: 'Estatus', get: (r) => STATUS[r.status] },
    { label: 'Fecha de registro', get: (r) => fmtDateTime(r.created_at) },
    { label: 'Hora de llegada', get: (r) => (r.checked_in_at ? fmtDateTime(r.checked_in_at) : '') },
  );
  for (const f of fc.custom || []) cols.push({ label: f.label, get: (r) => r.custom_answers?.[f.key] });
  if (event.food_enabled) {
    cols.push(
      { label: 'Requiere alimentos', get: (r) => r.requires_food },
      { label: 'Tipo de alimentación', get: (r) => (r.diet_type === 'otra' ? `Otra: ${r.diet_other || ''}` : DIETS[r.diet_type] || '') },
    );
    if (sensitive) cols.push(
      { label: 'Alergias', get: (r) => (r.health?.has_allergies ? r.health.allergies : 'No') },
      { label: 'Restricciones', get: (r) => (r.health?.has_restrictions ? r.health.restrictions : 'No') },
      { label: 'Observaciones alimentarias', get: (r) => r.health?.notes },
    );
  }
  return cols;
}

export function exportAttendees(kind, event, rows, { sensitive = false } = {}) {
  const cols = attendeeColumns(event, { sensitive });
  const name = `Asistentes_${event.name}`;
  if (kind === 'csv') exportCSV(name, cols, rows);
  if (kind === 'xlsx') exportXLSX(name, [{ name: 'Asistentes', columns: cols, rows }]);
  if (kind === 'pdf') {
    const short = [cols[0], cols[1], cols[4], cols[5], cols[9], cols[10]];
    exportPDF(name, {
      title: `Lista de asistentes: ${event.name}`, subtitle: `${fmtDate(event.event_date)} · ${rows.length} personas`,
      landscape: true, confidential: true, sections: [{ columns: short, rows }],
    });
  }
}

const count = (rows, fn) => rows.reduce((a, r) => a + (fn(r) ? 1 : 0), 0);

// Reporte integral del evento (distribuciones, asistencia, alimentos, contacto)
export function exportEventReport(kind, event, rows, { sensitive = false } = {}) {
  const active = rows.filter((r) => r.status !== 'cancelo');
  const bySchool = [...attendeeSchools().map((s) => [s.name, count(active, (r) => r.person?.school_id === s.id)]),
    ['Sin escuela asignada', count(active, (r) => !r.person?.school_id)]].filter((x) => x[1] > 0);
  const byType = Object.entries(GUEST_TYPES).map(([k, l]) => [l, count(active, (r) => r.guest_type === k)]).filter((x) => x[1] > 0);
  const byStatus = Object.entries(STATUS).map(([k, l]) => [l, count(rows, (r) => r.status === k)]);
  const attended = count(rows, (r) => r.status === 'asistio');
  const general = [
    ['Evento', event.name], ['Fecha', fmtDate(event.event_date)],
    ['Horario', `${fmtTime(event.start_time)}${event.end_time ? ' – ' + fmtTime(event.end_time) : ''}`],
    ['Lugar', event.venue || ''], ['Modalidad', MODALITIES[event.modality]],
    ['Escuela organizadora', event.school_id ? schoolName(event.school_id) : ''],
    ['Responsable', event.organizer_name || staffName(event.created_by)],
    ['Capacidad', event.has_capacity_limit ? event.capacity : 'Sin límite'],
    ['Registrados (sin cancelaciones)', active.length],
    ['Asistieron', attended], ['No asistieron', count(rows, (r) => r.status === 'no_asistio')],
    ['Porcentaje de asistencia', `${pct(attended, active.length)}%`],
  ];
  const pairCols = (a, b) => [{ label: a, get: (x) => x[0] }, { label: b, get: (x) => x[1] }];
  const food = event.food_enabled ? foodSummary(rows, { sensitive }) : null;
  const contactCols = [
    { label: 'Nombre', get: (r) => `${r.person?.first_name} ${r.person?.last_name}` },
    { label: 'Correo', get: (r) => r.person?.email }, { label: 'Teléfono', get: (r) => r.person?.phone },
    { label: 'Procedencia', get: (r) => r.person?.organization }, { label: 'Estatus', get: (r) => STATUS[r.status] },
  ];
  const name = `Reporte_${event.name}`;

  if (kind === 'xlsx') {
    const sheets = [
      { name: 'Resumen', columns: pairCols('Indicador', 'Valor'), rows: general },
      { name: 'Por escuela', columns: pairCols('Escuela', 'Personas'), rows: bySchool },
      { name: 'Por tipo de invitado', columns: pairCols('Tipo de invitado', 'Personas'), rows: byType },
      { name: 'Asistencia', columns: pairCols('Estatus', 'Personas'), rows: byStatus },
      { name: 'Asistentes', columns: attendeeColumns(event, { sensitive }), rows },
      { name: 'Contacto', columns: contactCols, rows: active },
    ];
    if (food) sheets.splice(4, 0, { name: 'Alimentos', columns: pairCols('Concepto', 'Personas'), rows: food.totals });
    if (food && sensitive) sheets.splice(5, 0, { name: 'Alergias y restricciones', columns: food.detailCols, rows: food.detail });
    exportXLSX(name, sheets);
  } else if (kind === 'pdf') {
    const sections = [
      { heading: 'Información general', pairs: general },
      { heading: 'Distribución por escuela', columns: pairCols('Escuela', 'Personas'), rows: bySchool },
      { heading: 'Distribución por tipo de invitado', columns: pairCols('Tipo de invitado', 'Personas'), rows: byType },
      { heading: 'Asistencia y ausencias', columns: pairCols('Estatus', 'Personas'), rows: byStatus },
    ];
    if (food) sections.push({ heading: 'Necesidades alimentarias', columns: pairCols('Concepto', 'Personas'), rows: food.totals });
    if (food && sensitive && food.detail.length) sections.push({ heading: 'Alergias y restricciones', columns: food.detailCols, rows: food.detail });
    sections.push({ heading: 'Datos de contacto', columns: contactCols, rows: active });
    exportPDF(name, { title: `Reporte del evento: ${event.name}`, subtitle: fmtDate(event.event_date), sections, confidential: true });
  } else {
    exportCSV(name, attendeeColumns(event, { sensitive }), rows);
  }
}

// Resumen alimentario (para panel y para el proveedor de catering)
export function foodSummary(rows, { sensitive = false } = {}) {
  const active = rows.filter((r) => r.status !== 'cancelo' && r.status !== 'no_asistio');
  const eat = active.filter((r) => r.requires_food);
  const totals = [
    ['Personas que requieren alimentos', eat.length],
    ...Object.entries(DIETS).map(([k, l]) => [`Alimentación ${l.toLowerCase()}`, count(eat, (r) => r.diet_type === k)]),
    ['Sin tipo de alimentación especificado', count(eat, (r) => !r.diet_type)],
  ];
  const allergyCounts = {};
  if (sensitive) {
    totals.push(['Personas con alergias', count(eat, (r) => r.health?.has_allergies)]);
    totals.push(['Personas con restricciones alimentarias', count(eat, (r) => r.health?.has_restrictions)]);
    for (const r of eat) for (const a of r.health?.allergies || []) allergyCounts[a] = (allergyCounts[a] || 0) + 1;
  }
  const detail = sensitive ? eat.filter((r) => r.health?.has_allergies || r.health?.has_restrictions || r.diet_type === 'otra' || r.health?.notes) : [];
  const detailCols = [
    { label: 'Nombre', get: (r) => `${r.person?.first_name} ${r.person?.last_name}` },
    { label: 'Alimentación', get: (r) => (r.diet_type === 'otra' ? `Otra: ${r.diet_other || ''}` : DIETS[r.diet_type] || '') },
    { label: 'Alergias', get: (r) => (r.health?.has_allergies ? r.health.allergies : 'No') },
    { label: 'Restricciones', get: (r) => (r.health?.has_restrictions ? r.health.restrictions : 'No') },
    { label: 'Observaciones', get: (r) => r.health?.notes },
  ];
  return { eat, totals, allergyCounts, detail, detailCols };
}

// Documento para el proveedor de alimentos
export function exportCatering(kind, event, rows, { sensitive }) {
  const s = foodSummary(rows, { sensitive });
  const name = `Requerimientos_alimentos_${event.name}`;
  const pairCols = [{ label: 'Concepto', get: (x) => x[0] }, { label: 'Cantidad', get: (x) => x[1] }];
  const allergyRows = Object.entries(s.allergyCounts).sort((a, b) => b[1] - a[1]);
  const header = [
    ['Evento', event.name], ['Fecha', fmtDate(event.event_date)],
    ['Horario', `${fmtTime(event.start_time)}${event.end_time ? ' – ' + fmtTime(event.end_time) : ''}`],
    ['Lugar', event.venue || ''], ['Contacto', event.contact_info || ''],
  ];
  if (kind === 'xlsx') {
    const sheets = [
      { name: 'Evento', columns: pairCols, rows: header },
      { name: 'Totales', columns: pairCols, rows: s.totals },
    ];
    if (sensitive) {
      sheets.push({ name: 'Alergias', columns: [{ label: 'Alergia', get: (x) => x[0] }, { label: 'Personas', get: (x) => x[1] }], rows: allergyRows });
      sheets.push({ name: 'Detalle individual', columns: s.detailCols, rows: s.detail });
    }
    exportXLSX(name, sheets);
  } else {
    const sections = [{ heading: 'Datos del servicio', pairs: header }, { heading: 'Totales', columns: pairCols, rows: s.totals }];
    if (sensitive && allergyRows.length) sections.push({ heading: 'Alergias por tipo', columns: [{ label: 'Alergia', get: (x) => x[0] }, { label: 'Personas', get: (x) => x[1] }], rows: allergyRows });
    if (sensitive && s.detail.length) sections.push({ heading: 'Necesidades individuales', columns: s.detailCols, rows: s.detail });
    sections.push({ text: 'Conteos calculados sobre registros activos (excluye cancelaciones e inasistencias). Documento con datos de salud: compártase solo con el proveedor responsable del servicio.' });
    exportPDF(name, { title: 'Requerimientos de alimentos', subtitle: event.name, sections, confidential: sensitive });
  }
}
