# 06 · Manual para importar archivos CSV o Excel

## Antes de empezar

- Formatos aceptados: **.csv, .xlsx, .xls** (máximo 10 MB). Se lee la primera hoja del archivo.
- La primera fila debe tener los encabezados.
- Obligatorios por persona: **Nombre**, **Apellidos** y **Correo electrónico**. Si el archivo trae una sola columna con el nombre completo, la plataforma lo divide automáticamente.
- Puede descargar una plantilla ya adaptada al evento en el paso 1 (**Descargar plantilla de Excel**). En la carpeta `docs/` también hay un ejemplo: `plantilla_asistentes.csv`.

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
| Escuela | "Escuela de Negocios", "Negocios", "EN" · "Humanidades", "EHE" · "Ciencias Sociales", "ECSG" · "Ingeniería", "EIC" · "Externo", "Otra" |
| Tipo de invitado | Estudiante/Alumno · Profesor/Docente · Colaborador/Staff · Directivo/Director · Externo/Invitado · Ponente/Speaker |
| Estatus | Registrado · Confirmado · Pendiente · Asistió · No asistió · Canceló |
| Requiere alimentos | Sí / No |
| Alimentación | Omnívora · Vegetariana · Vegana · Pescetariana · cualquier otro texto se guarda como "Otra" |
| Alergias | Lista separada por comas: "Gluten, Soya" |

## Paso 3 · Vista previa y corrección

La plataforma muestra cuántas filas son **nuevas y válidas**, cuántas **ya están registradas** y cuántas tienen **errores** (correo inválido, nombre faltante, escuela no reconocida o duplicado dentro del archivo).

- Corrija los errores directamente en las celdas marcadas en rojo. La validación se actualiza al momento.
- **Descargar errores** genera un CSV con las filas problemáticas para corregirlas en Excel.
- **Importar N registros** guarda solo las filas válidas.
- **Cancelar importación** descarta todo y no guarda nada.

## Paso 4 · Resultado

Verá el resumen: **importadas**, **actualizadas**, **duplicadas omitidas** y **rechazadas**, con el motivo de cada rechazo (por ejemplo, cupo lleno). Puede descargar la lista de rechazados.

Si la persona ya existe en la plataforma por otro evento, se reutilizan sus datos: no se crea un duplicado.
