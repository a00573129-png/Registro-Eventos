// Catálogos y etiquetas en español (coinciden con los tipos de la base de datos)

export const ROLES = {
  superadmin: 'Superadministrador',
  admin: 'Administrador',
  director: 'Administrador de evento / Director',
};

export const STATUS = {
  registrado: 'Registrado',
  pendiente: 'Pendiente de confirmación',
  confirmado: 'Confirmado',
  asistio: 'Asistió',
  no_asistio: 'No asistió',
  cancelo: 'Canceló',
};

export const GUEST_TYPES = {
  estudiante: 'Estudiante',
  profesor: 'Profesor',
  colaborador: 'Colaborador',
  directivo: 'Directivo',
  externo: 'Invitado externo',
  ponente: 'Ponente',
  otro: 'Otro',
};

export const DIETS = {
  omnivora: 'Omnívora',
  vegetariana: 'Vegetariana',
  vegana: 'Vegana',
  pescetariana: 'Pescetariana',
  otra: 'Otra',
};

export const MODALITIES = {
  presencial: 'Presencial',
  virtual: 'Virtual',
  hibrida: 'Híbrida',
};

// Alérgenos orientativos (se pueden agregar otros manualmente)
export const ALLERGENS = ['Gluten', 'Lactosa', 'Frutos secos', 'Cacahuates', 'Mariscos', 'Huevo', 'Soya'];

// Campos estándar opcionales del formulario de asistentes (configurables por evento)
export const STANDARD_FIELDS = {
  phone: 'Teléfono',
  institutional_id: 'Matrícula o identificador institucional',
  program: 'Carrera o programa académico',
  organization: 'Empresa u organización',
  position: 'Cargo o puesto',
};

export const DEFAULT_FORM_CONFIG = {
  standard: {
    phone: { enabled: true, required: false },
    institutional_id: { enabled: true, required: false },
    program: { enabled: true, required: false },
    organization: { enabled: true, required: false },
    position: { enabled: true, required: false },
  },
  custom: [],
};

export const CUSTOM_FIELD_TYPES = {
  text: 'Texto corto',
  textarea: 'Texto largo',
  number: 'Número',
  date: 'Fecha',
  select: 'Lista de opciones',
  checkbox: 'Casilla (sí / no)',
};

export const ACTIONS = {
  insert: 'Creación', update: 'Modificación', delete: 'Eliminación',
  invite: 'Invitación', resend: 'Reenvío de acceso', activate: 'Activación', deactivate: 'Desactivación',
};

export const ENTITIES = {
  events: 'Evento', people: 'Persona', registrations: 'Registro', registration_health: 'Datos sensibles',
  profiles: 'Administrador', event_admins: 'Asignación',
};

// Paleta categórica de gráficas (validada para daltonismo; ver docs)
export const CHART_COLORS = ['#2350C8', '#D98E04', '#2AA198', '#9B59B6', '#D1495B'];
export const TEC_BLUE = '#0834A4';
