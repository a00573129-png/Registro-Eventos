# 02 · Configurar Supabase

Tiempo estimado: 30 minutos. No requiere programar. Solo hay que copiar, pegar y hacer clic.

## Paso 1. Crear el proyecto

1. Entre a <https://supabase.com> y cree una cuenta, de preferencia con un correo institucional del área responsable.
2. Haga clic en **New project**. Elija un nombre (por ejemplo, `tec-eventos`), una contraseña segura para la base de datos (guárdela) y la región más cercana.
3. Espere a que el proyecto termine de crearse.

> Para uso institucional se recomienda un plan de pago. En el plan gratuito, los proyectos pueden pausarse por inactividad y el envío de correos tiene límites bajos.

## Paso 2. Crear las tablas y la seguridad

1. En el menú izquierdo abra **SQL Editor** → **New query**.
2. Abra el archivo `sql/01_esquema.sql` de este proyecto, copie todo su contenido, péguelo y presione **Run**.
3. Repita el procedimiento, **en este orden**, con:
   - `sql/02_funciones.sql`
   - `sql/03_seguridad_rls.sql`
   - `sql/04_storage_realtime.sql`
   - `sql/05_datos_iniciales.sql`
   - `sql/06_ajustes_registro_simple.sql` (registro simplificado: correo opcional, procedencia libre, categorías nuevas)
   - `sql/07_formularios_publicos.sql` (Admisiones, tipos de registro y formulario público de inscripción)
   - `sql/08_dashboard_por_escuela_organizadora.sql` (dashboard filtrado por escuela organizadora y procedencias)
   - `sql/09_campos_personalizados_publicos.sql` (campos propios del evento en el formulario público)
   - `sql/10_lugares_y_pase.sql` (lista de lugares, control de horarios y pase digital)
4. Cada script debe terminar con el mensaje *Success*. Si alguno marca error, no continúe: revise que ejecutó los anteriores en orden.

## Paso 3. Configurar la autenticación

En **Authentication**:

1. **Desactive los registros públicos.** En la configuración de inicio de sesión (*Sign In / Providers*), apague **Allow new users to sign up**. Las cuentas solo se crean por invitación del superadministrador.
2. Deje habilitado el proveedor **Email**.
3. En **URL Configuration**:
   - **Site URL**: la dirección donde se publicará la plataforma. Ejemplo: `https://eventos.tec.mx/`.
   - **Redirect URLs**: agregue esa misma dirección. Mientras hace pruebas, agregue también la dirección local, por ejemplo `http://localhost:8000/`.
4. **Correo (recomendado):** en **SMTP Settings**, configure el servidor de correo institucional. Así las invitaciones y recuperaciones llegan desde una cuenta oficial y sin los límites del servicio de prueba.
5. *(Opcional)* En **Email Templates**, traduzca al español los textos de *Invite user* y *Reset password*.

## Paso 4. Desplegar la función para invitar administradores

Esta función es la única pieza que usa la clave secreta, y se ejecuta en los servidores de Supabase.

**Opción A: desde la computadora (recomendada)**

1. Instale la herramienta de Supabase: <https://supabase.com/docs/guides/cli>
2. En una terminal, dentro de la carpeta del proyecto:
   ```bash
   supabase login
   supabase link --project-ref SU_ID_DE_PROYECTO
   supabase functions deploy admin-users
   ```
   El *ID de proyecto* aparece en la URL del panel: `https://supabase.com/dashboard/project/ESTE_ES_EL_ID`.
3. *(Opcional)* Para permitir invitaciones solo a correos institucionales:
   ```bash
   supabase secrets set ALLOWED_EMAIL_DOMAINS=tec.mx,exatec.tec.mx
   supabase secrets set ALLOWED_ORIGIN=https://eventos.tec.mx
   ```

**Opción B: desde el panel web**

En **Edge Functions** → **Deploy a new function** → editor. Use el nombre exacto `admin-users`, pegue el contenido de `supabase/functions/admin-users/index.ts` y despliegue.

Supabase proporciona automáticamente a la función las variables `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY`. **No** hay que copiarlas en ningún archivo.

## Paso 5. Conectar la plataforma

1. En **Project Settings** → **API**, copie:
   - **Project URL**
   - la clave pública: **anon** (o **publishable**, según su panel). **Nunca** copie la `service_role` ni la `secret`.
2. Abra `js/config.js` y reemplace:
   ```js
   SUPABASE_URL: 'https://TU-PROYECTO.supabase.co',
   SUPABASE_ANON_KEY: 'TU-CLAVE-PUBLICA-ANON',
   ```

## Paso 6. Probar en su computadora

La plataforma debe abrirse desde un servidor web; abrir el archivo con doble clic no funciona. Para probar localmente:

```bash
# En la carpeta del proyecto (requiere Python instalado)
python -m http.server 8000
```

Abra <http://localhost:8000> y continúe con [03 · Primer superadministrador](03-primer-superadministrador.md).

## Verificación rápida

| Revisión | Dónde |
|---|---|
| 9 tablas creadas y escuelas/categorías con datos | Table Editor |
| Candado "RLS enabled" en todas las tablas | Table Editor |
| Bucket `event-images` | Storage |
| Función `admin-users` desplegada | Edge Functions |
| Registros públicos desactivados | Authentication |

## Problemas frecuentes

- **"Falta configurar la conexión"**: `js/config.js` todavía tiene los valores de ejemplo.
- **"Tu cuenta no está activa"**: el usuario existe en Auth, pero su perfil no está activo. Revise [03](03-primer-superadministrador.md).
- **No llegan los correos de invitación**: configure el SMTP institucional (Paso 3.4) y revise la carpeta de correo no deseado.
- **El enlace de invitación lleva a otra página**: revise *Site URL* y *Redirect URLs* (Paso 3.3).
