// Sección "Asistencia": registro de llegada el día del evento
import { renderWithPicker } from './parts/picker.js';
import { renderAttendance } from './parts/attendance.js';

export const render = (el, params) => renderWithPicker(el, params, {
  base: '/asistencia',
  eyebrow: 'Control de asistencia',
  title: 'Asistencia',
  lead: 'Localiza a cada persona con la búsqueda rápida y marca su llegada. Los indicadores se actualizan al instante para todos los administradores.',
  renderPart: renderAttendance,
});
