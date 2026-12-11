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
// (Nombre, apellidos, puesto y procedencia siempre se muestran en el formulario.)
export const STANDARD_FIELDS = {
  email: 'Correo electrónico',
  phone: 'Teléfono',
  institutional_id: 'Matrícula o identificador institucional',
  program: 'Carrera o programa académico',
};

export const DEFAULT_FORM_CONFIG = {
  standard: {
    email: { enabled: true, required: false },
    phone: { enabled: true, required: false },
    institutional_id: { enabled: true, required: false },
    program: { enabled: true, required: false },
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

// Tipos de registro: cada uno define los campos del formulario (todos obligatorios) y si incluye alimentos
export const TEMPLATES = {
  externos_basico: {
    label: 'Estudiantes externos', desc: 'Alumnos de otras escuelas o preparatorias.', food: false,
    fields: [['first_name', 'Nombre'], ['last_name', 'Apellidos'], ['organization', 'Escuela de procedencia'], ['phone', 'Teléfono']],
  },
  comunidad_tec: {
    label: 'Comunidad Tec', desc: 'Alumnos y profesores del Tecnológico de Monterrey.', food: false,
    fields: [['first_name', 'Nombre'], ['last_name', 'Apellidos'], ['email', 'Correo institucional'], ['institutional_id', 'Matrícula o nómina']],
  },
  externos_alimentos: {
    label: 'Estudiantes externos con alimentos', desc: 'Alumnos de otras escuelas, con preferencias y alergias alimentarias.', food: true,
    fields: [['first_name', 'Nombre'], ['last_name', 'Apellidos'], ['organization', 'Escuela de procedencia'], ['phone', 'Teléfono']],
  },
  visitantes: {
    label: 'Visitantes externos', desc: 'Personas de empresas e instituciones.', food: false,
    fields: [['first_name', 'Nombre'], ['last_name', 'Apellidos'], ['phone', 'Teléfono'], ['organization', 'Institución o empresa'], ['position', 'Cargo']],
  },
  visitantes_alimentos: {
    label: 'Visitantes externos con alimentos', desc: 'Empresas e instituciones, con preferencias y alergias alimentarias.', food: true,
    fields: [['first_name', 'Nombre'], ['last_name', 'Apellidos'], ['phone', 'Teléfono'], ['organization', 'Institución o empresa'], ['position', 'Cargo']],
  },
  personalizado: {
    label: 'Personalizado', desc: 'Nombre, apellidos, puesto y procedencia, más los campos que elijas abajo.', food: null, fields: null,
  },
};

export const SOURCES = { manual: 'Manual', importacion: 'Importado', qr: 'Código QR', formulario: 'Formulario público' };
