# Plataforma de Gestión de Eventos · Tecnológico de Monterrey

Aplicación web para crear eventos, registrar asistentes (de forma manual o con archivos CSV/Excel), controlar la asistencia, organizar la logística de alimentos y generar reportes. Cuenta con varios administradores, cada uno con sus propios permisos.

- **Front-end:** HTML, CSS y JavaScript sin compilación. Se publica en cualquier servidor web.
- **Back-end:** Supabase (PostgreSQL, Auth, Storage, Realtime y Edge Functions).
- **Seguridad:** los permisos se validan en la base de datos con Row Level Security. La interfaz solo los refleja.

## Puesta en marcha (resumen)

1. Cree un proyecto en Supabase y ejecute los scripts de `sql/` en orden (01 a 10) → [docs/02-configurar-supabase.md](docs/02-configurar-supabase.md)
2. Despliegue la función `supabase/functions/admin-users`. Es la que permite invitar administradores.
3. Escriba la URL y la clave pública del proyecto en `js/config.js`.
4. Cree el primer superadministrador → [docs/03-primer-superadministrador.md](docs/03-primer-superadministrador.md)
5. Coloque el logotipo oficial en `assets/logo-tec.png` (o cambie `LOGO_URL` en `js/config.js`).
6. Publique la carpeta en el servidor → [docs/08-publicacion.md](docs/08-publicacion.md)

## Estructura

```
index.html                 Página única de la aplicación (administradores)
registro.html              Formulario público de inscripción (sin iniciar sesión)
pase.html                  Pase digital del asistente (se abre con su código QR)
css/base.css               Colores, tipografía y estilos globales
css/app.css                Estructura, navegación y componentes
js/config.js               Conexión a Supabase y logotipo (único archivo a editar)
js/app.js                  Arranque, sesión, menú y rutas
js/data.js                 Todas las consultas a la base de datos
js/views/                  Pantallas: dashboard, eventos, calendario, asistentes, asistencia, administradores, configuración
js/views/parts/            Componentes del evento: asistentes, formulario, importación, alimentos, asistencia, reportes
js/lib/                    Importación, exportación (CSV/Excel/PDF) y gráficas
sql/                       Esquema, funciones, políticas RLS, almacenamiento y catálogos
supabase/functions/        Edge Function para invitar y desactivar administradores
docs/                      Manuales en español
```

## Documentación

| Documento | Para quién |
|---|---|
| [01 · Arquitectura y modelo de datos](docs/01-arquitectura.md) | Responsable técnico |
| [02 · Configurar Supabase](docs/02-configurar-supabase.md) | Responsable técnico |
| [03 · Primer superadministrador](docs/03-primer-superadministrador.md) | Responsable técnico |
| [04 · Agregar administradores](docs/04-manual-administradores.md) | Superadministrador |
| [05 · Crear eventos](docs/05-manual-eventos.md) | Todos los administradores |
| [06 · Importar archivos](docs/06-manual-importacion.md) | Todos los administradores |
| [07 · Consultar, asistencia y exportar](docs/07-manual-registros-y-reportes.md) | Todos los administradores |
| [08 · Publicar en un servidor](docs/08-publicacion.md) | Responsable técnico / TI |
| [09 · Tipos de registro y formulario público](docs/09-formularios-publicos.md) | Todos los administradores |

## Extensiones previstas

- **Códigos QR:** cada registro ya tiene un `qr_token` único. Desde la tabla de asistentes se genera el QR, y en *Asistencia* se lee con escáner. Falta solo el envío por correo a cada asistente.
- **Formulario público:** ya disponible (`registro.html`). Pendiente opcional: enviar el QR por correo al registrarse.
