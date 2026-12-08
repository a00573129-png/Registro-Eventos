# 03 · Crear el primer superadministrador

El primer superadministrador se crea a mano, una sola vez. Todos los demás administradores se invitan desde la plataforma.

1. En Supabase abra **Authentication** → **Users** → **Add user** → **Create new user**.
2. Escriba el correo institucional y una contraseña segura (mínimo 8 caracteres). Marque **Auto Confirm User** si aparece la opción.
3. Abra **SQL Editor** → **New query**, pegue lo siguiente **cambiando el correo y el nombre**, y presione **Run**:

   ```sql
   update public.profiles
      set role = 'superadmin', active = true, full_name = 'Nombre Apellido'
    where email = 'correo@tec.mx';
   ```

   Debe aparecer `Success. 1 row affected`. Si dice `0 rows`, revise que el correo sea exactamente el mismo del paso 2.

4. Abra la plataforma e inicie sesión con ese correo y contraseña. En el menú debe aparecer la sección **Administradores**.

## Recomendaciones

- Tenga al menos **dos** superadministradores activos, para no perder el control si una persona deja la institución. La plataforma no permite desactivar al último superadministrador.
- No comparta cuentas. Cada persona debe usar sus propias credenciales, porque el historial registra quién hizo cada cambio.
