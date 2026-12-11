// Sección "Registro de asistentes": administración de asistentes por evento
import { renderWithPicker } from './parts/picker.js';
import { renderAttendees } from './parts/attendees.js';

export const render = (el, params) => renderWithPicker(el, params, {
  base: '/registro',
  eyebrow: 'Registro de asistentes',
  title: 'Registro de asistentes',
  lead: 'Selecciona un evento para agregar, buscar, editar o exportar a sus asistentes. Cada evento mantiene su propia base de registros.',
  renderPart: renderAttendees,
});
