# 09 · Tipos de registro y formulario público de inscripción

## Tipos de registro

Al crear o editar un evento, en la sección **Tipo de registro** se elige qué datos se piden a cada persona:

| Tipo | Datos (todos obligatorios) | Alimentos |
|---|---|:-:|
| Estudiantes externos | Nombre, apellidos, escuela de procedencia, teléfono | No |
| Comunidad Tec | Nombre, apellidos, correo institucional, matrícula o nómina | No |
| Estudiantes externos con alimentos | Nombre, apellidos, escuela de procedencia, teléfono | Sí |
| Visitantes externos | Nombre, apellidos, teléfono, institución o empresa, cargo | No |
| Visitantes externos con alimentos | Nombre, apellidos, teléfono, institución o empresa, cargo | Sí |
| Personalizado | Nombre, apellidos, puesto y procedencia, más los campos que se elijan | Opcional |

El tipo elegido define tanto el formulario que usan los administradores como el formulario público. Además, se pueden agregar campos propios del evento.

**Clasificación automática:**
- Los registros externos quedan como *Otra / Externo* en los reportes por escuela.
- En **Comunidad Tec**, una matrícula que empieza con **A** se registra como *Estudiante* y una que empieza con **L** como *Profesor*.

**Admisiones** aparece como área organizadora en "Escuela o departamento organizador", pero no se usa para clasificar asistentes.

## Formulario público

1. Al crear o editar el evento, active **Formulario público de inscripción**.
2. Abra el evento → pestaña **Formulario público**. Ahí encontrará:
   - el **enlace** para compartir (botones Copiar y Abrir);
   - el **código QR** del formulario, para carteles o presentaciones;
   - el interruptor para activarlo o desactivarlo en cualquier momento.
3. Quien abra el enlace ve el nombre, la fecha, la hora y la sede del evento, y solo los campos de su tipo de registro.
4. Cada registro se agrega **automáticamente** a la lista de asistentes, con origen "Formulario público". Aparece al instante para los administradores conectados.
5. Al terminar, la persona recibe su **pase digital** con un código QR. Al escanearlo con el celular se abre el pase con su nombre, el estatus de su registro y los datos del evento (fecha, hora, lugar e indicaciones). En la entrada, el mismo QR se lee en *Asistencia* → *Código QR* para registrar su llegada.

### Reglas automáticas
- El formulario se cierra solo después de la fecha límite de registro, a partir del día siguiente al evento o cuando se llena el cupo.
- Si la persona ya está registrada (mismo correo o, si no hay correo, mismo nombre completo), se le avisa y no se duplica.
- Si el evento requiere confirmación, los registros entran como *Pendiente de confirmación*.
- Se pide aceptar el uso de los datos. Puede agregar el enlace al aviso de privacidad institucional en `js/config.js` (`PRIVACY_URL`).
- Incluye una protección básica contra registros automáticos. Si el formulario se compartirá abiertamente en redes sociales, conviene vigilar los registros y desactivarlo si recibe registros falsos.

### Seguridad
El formulario no inicia sesión ni puede leer información. Solo puede ejecutar dos funciones de la base de datos: consultar los datos públicos del evento y crear un registro en ese evento. Las listas de asistentes siguen siendo visibles únicamente para los administradores autorizados.
