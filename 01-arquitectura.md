# 01 · Arquitectura, modelo de datos y permisos

## 1. Arquitectura técnica

```
Navegador (HTML + CSS + JS)  ──HTTPS──►  Supabase
  · index.html (aplicación de una página)    · Auth: inicio de sesión, invitaciones, recuperación
  · js/config.js (URL + clave pública)       · PostgreSQL + RLS: datos y permisos
                                             · Storage: imágenes de eventos
                                             · Realtime: cambios en vivo entre administradores
                                             · Edge Function admin-users: invitar / desactivar cuentas
```

- No hay servidor propio que mantener. El sitio es estático y toda la lógica sensible vive en la base de datos.
- La clave pública (anon) está en el navegador. Esto es seguro porque, sin una sesión válida y sin cumplir las políticas RLS, la clave no da acceso a ningún dato.
- La clave secreta (service_role) **solo** existe dentro de la Edge Function, en los servidores de Supabase.

### Librerías

| Uso | Librería |
|---|---|
| Base de datos y sesión | supabase-js 2 |
| Calendario | FullCalendar 6 |
| Gráficas | Chart.js 4 |
| CSV y Excel | SheetJS |
| PDF | jsPDF + AutoTable |
| Íconos | Lucide |
| QR | qrcode-generator |

## 2. Modelo de datos

```
auth.users ─1:1─ profiles ──┐ (created_by)
                            ├── events ──1:N── registrations ──N:1── people
schools ─┬─ events          │      │                │
         ├─ people          │      └─N:M─ event_admins ─ profiles
         └─ profiles        │                       │
event_categories ── events  │      registrations ─1:1─ registration_health (sensible)
                            └── activity_log (historial generado por triggers)
```

| Tabla | Contenido |
|---|---|
| `profiles` | Administradores: nombre, correo, rol, escuela, activo. Nace inactivo al crearse en Auth. |
| `schools` | Las 5 escuelas institucionales. |
| `event_categories` | Tipos de evento y su color en el calendario. |
| `events` | Toda la información del evento y su configuración de registro. `form_config` define los campos opcionales y personalizados. |
| `event_admins` | Administradores asignados a un evento, con permiso opcional de "datos sensibles". |
| `people` | Personas únicas, identificadas por su correo. Se reutilizan en varios eventos sin duplicarse. |
| `registrations` | Relación persona–evento: tipo de invitado, estatus, preferencias de alimentación, respuestas personalizadas, check-in y token QR. |
| `registration_health` | Alergias, restricciones y observaciones. Tabla separada con acceso restringido. |
| `activity_log` | Quién cambió qué y cuándo. Nunca guarda datos de salud. |

**Reglas clave**
- Una persona solo puede registrarse una vez por evento (`unique(event_id, person_id)`).
- Las preferencias alimentarias (vegetariana, vegana…) se guardan aparte de las alergias.
- Al marcar "Asistió", se guardan automáticamente la hora de llegada y quién la registró.
- Si el evento tiene cupo, la base de datos impide superarlo.

## 3. Permisos

| Acción | Superadmin | Administrador | Director |
|---|:-:|:-:|:-:|
| Ver calendario y fichas de todos los eventos (sin datos personales) | ✓ | ✓ | ✓ |
| Crear eventos | ✓ | ✓ | ✓ |
| Editar eventos y gestionar sus asistentes | Todos | Creados o asignados | Creados o asignados |
| Eliminar eventos | Todos | Los que creó | Los que creó |
| Ver alergias y restricciones | ✓ | Creador o asignado con "datos sensibles" | Igual |
| Asignar administradores a un evento | ✓ | Si es el creador | Si es el creador |
| Invitar, editar roles y desactivar cuentas | ✓ | — | — |
| Historial de actividad | Todo | De sus eventos | De sus eventos |

**Dónde se aplican**
1. **RLS en cada tabla** (`sql/03_seguridad_rls.sql`), con las funciones `is_staff()`, `is_superadmin()`, `can_manage_event()` y `can_view_health()`.
2. **Funciones RPC** (`register_attendee`, `import_registrations`, `check_in_by_token`, `dashboard_stats`), que verifican los permisos antes de escribir.
3. **Triggers de protección.** Nadie que no sea superadmin puede cambiar su propio rol, su escuela o su estado. Tampoco se puede dejar la plataforma sin superadministradores activos.
4. **Edge Function**: verifica que quien invita sea superadmin activo.

La interfaz oculta los botones que el usuario no puede usar, pero aunque alguien llamara a la API directamente, la base de datos rechazaría la operación.

## 4. Estructura visual

- **Navegación lateral fija**: Dashboard, Eventos, Calendario, Registro de asistentes, Asistencia, Administradores (solo superadmin) y Configuración. En celular se convierte en un menú desplegable.
- **Encabezado editorial** en cada sección: etiqueta azul, título serif y descripción breve.
- **Cifras** en tipografía serif grande, separadas por filetes en lugar de tarjetas.
- **Ficha de evento con pestañas**: Resumen · Asistentes · Alimentación · Asistencia · Importar · Historial.
- **Paleta**: azul #0834A4 como color principal, negro, blanco y grises. Las gráficas de varias series usan una paleta validada para personas con daltonismo.
- **Tipografía**: Source Serif 4 en encabezados y Source Sans 3 en la interfaz.
