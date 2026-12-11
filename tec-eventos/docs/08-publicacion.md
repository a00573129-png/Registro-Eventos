# 08 · Publicar la plataforma en un servidor institucional

La plataforma es un **sitio estático**: solo archivos HTML, CSS y JavaScript. No necesita PHP, Node.js ni base de datos en el servidor, porque los datos viven en Supabase.

## Requisitos

- Cualquier servidor web: Apache, Nginx, IIS o un servicio de hosting estático.
- **HTTPS obligatorio**. El inicio de sesión no debe usarse sin cifrado.
- Salida a internet hacia `*.supabase.co`, `cdn.jsdelivr.net`, `cdn.sheetjs.com`, `fonts.googleapis.com` y `fonts.gstatic.com`.

## Pasos

1. Verifique que `js/config.js` tenga la URL y la clave pública correctas.
2. Coloque el logotipo oficial en `assets/logo-tec.png`, o cambie `LOGO_URL`.
3. Copie **toda la carpeta del proyecto** al directorio público del servidor. Puede excluir `sql/`, `supabase/` y `docs/`, que no se necesitan para que el sitio funcione.
4. En Supabase → **Authentication** → **URL Configuration**, ponga la dirección final en **Site URL** y en **Redirect URLs**, por ejemplo `https://eventos.tec.mx/`. Si la plataforma va en una subcarpeta, incluya la ruta completa: `https://www.tec.mx/eventos/`.
5. Si configuró `ALLOWED_ORIGIN` en la Edge Function, actualícelo con el mismo dominio.
6. Abra la dirección, inicie sesión y cree un evento de prueba.

No se requieren reglas de reescritura de URL: la navegación usa `#/ruta`.

## Encabezados de seguridad recomendados (TI)

```
Strict-Transport-Security: max-age=31536000
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdn.sheetjs.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://*.supabase.co; connect-src https://*.supabase.co wss://*.supabase.co
```

## Alojar las librerías en el servidor propio (opcional)

Si la política de TI no permite cargar librerías desde CDN, descargue los archivos indicados en las etiquetas `<script>` de `index.html`, guárdelos en `assets/vendor/` y cambie las rutas. Haga lo mismo con las fuentes si es necesario.

## Actualizaciones futuras

- **Cambios visuales**: `css/base.css` (colores y tipografía) y `css/app.css` (componentes).
- **Nuevos catálogos**: categorías desde *Configuración*; escuelas en la tabla `schools`.
- **Nuevos campos de asistentes**: use los *campos personalizados* de cada evento. No requiere tocar código.
- **Cambios de base de datos**: agréguelos como nuevos scripts SQL numerados (`06_…sql`). No modifique los ya ejecutados.
