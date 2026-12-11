# 06 · Manual para importar archivos CSV o Excel

## Antes de empezar

- Sirve cualquier lista en **Excel (.xlsx, .xls) o CSV** (máximo 10 MB). Se lee la primera hoja.
- El CSV puede estar separado por comas o por punto y coma, y guardado desde Excel con o sin UTF-8: los acentos se leen bien en ambos casos.
- **No se necesita plantilla.** La primera fila debe tener encabezados, pero pueden llamarse como quieras: en el paso 2 eliges qué columna es cuál.
- **Lo único obligatorio es el nombre de cada persona**: en dos columnas (Nombre y Apellidos) o en una (Nombre completo, que se divide automáticamente).
- Lo recomendable es incluir también **Puesto** y **Procedencia** (escuela, empresa u organización, escrita libremente).
- La pantalla de importación muestra estas indicaciones y un ejemplo.

## Paso 1 · Archivo

Abra el evento → pestaña **Importar**, y arrastre el archivo o haga clic para seleccionarlo.

## Paso 2 · Relacionar columnas

La plataforma reconoce automáticamente encabezados comunes como "Correo", "E-mail", "Matrícula" o "Escuela". Revise cada columna y corrija la relación si hace falta, o elija **No importar**.

Opciones:
- **Escuela si la celda está vacía o no se reconoce**: asigna una escuela por defecto. Si no elige ninguna, las escuelas no reconocidas se marcan como error.
- **Tipo de invitado por defecto**: se usa cuando el archivo no trae esa columna.
- **Personas ya registradas en el evento**: omitirlas o actualizar sus datos.

### Valores que se reconocen

| Campo | Ejemplos aceptados |
|---|---|
| Procedencia / Escuela | Texto libre. Si menciona una escuela del Tec ("Negocios", "EN", "Ingeniería", "EIC"…), se clasifica en esa escuela para los reportes. Cualquier otra ("Escuela de Derecho UANL", "CEMEX") se guarda tal cual y se clasifica como Otra / Externo. |
| Tipo de invitado | Estudiante/Alumno · Profesor/Docente · Colaborador/Staff · Directivo/Director · Externo/Invitado · Ponente/Speaker |
| Estatus | Registrado · Confirmado · Pendiente · Asistió · No asistió · Canceló |
| Requiere alimentos | Sí / No |
| Alimentación | Omnívora · Vegetariana · Vegana · Pescetariana · cualquier otro texto se guarda como "Otra" |
| Alergias | Lista separada por comas: "Gluten, Soya" |

## Paso 3 · Vista previa y corrección

La plataforma muestra cuántas filas son **nuevas y válidas**, cuántas **ya están registradas** y cuántas tienen **errores** (nombre o apellidos faltantes, correo mal escrito o persona repetida en el archivo). Para detectar repetidos se usa el correo; si no hay correo, el nombre completo.

- Corrija los errores directamente en las celdas marcadas en rojo. La validación se actualiza al momento.
- **Descargar errores** genera un CSV con las filas problemáticas para corregirlas en Excel.
- **Importar N registros** guarda solo las filas válidas.
- **Cancelar importación** descarta todo y no guarda nada.

## Paso 4 · Resultado

Verá el resumen: **importadas**, **actualizadas**, **duplicadas omitidas** y **rechazadas**, con el motivo de cada rechazo (por ejemplo, cupo lleno). Puede descargar la lista de rechazados.

Si la persona ya existe en la plataforma por otro evento, se reutilizan sus datos: no se crea un duplicado.
