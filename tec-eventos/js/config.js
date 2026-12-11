// =====================================================================
// CONFIGURACIÓN DE LA PLATAFORMA
// Sustituya estos valores por los de su proyecto de Supabase
// (Supabase > Project Settings > API).
//
// IMPORTANTE: aquí solo va la clave PÚBLICA "anon". Es segura en el navegador
// porque todos los permisos los controla la base de datos mediante RLS.
// NUNCA coloque aquí la clave "service_role".
// =====================================================================
export const CONFIG = {
  SUPABASE_URL: 'https://lyisiuqjxftnspxwqjoi.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_9j9h267OoxtkcOHFJpMIZQ_UKgq1b5g',

  // Nombre que aparece en la interfaz
  APP_NAME: 'Gestión de Eventos',
  INSTITUTION: 'Tecnológico de Monterrey',

  // Ruta del logotipo oficial (PNG o SVG). Si el archivo no existe se muestra el nombre en tipografía serif.
  LOGO_URL: 'assets/logo-tec.png',

  // Bucket de Supabase Storage para imágenes de eventos
  IMAGES_BUCKET: 'event-images',

  // Enlace al aviso de privacidad que se muestra en el formulario público (opcional)
  PRIVACY_URL: '',

  // Zona horaria institucional para mostrar fechas
  TIMEZONE: 'America/Mexico_City',
};
