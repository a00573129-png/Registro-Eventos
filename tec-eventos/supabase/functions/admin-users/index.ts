// =====================================================================
// Edge Function: admin-users
// Operaciones que requieren la clave de servicio (nunca expuesta al navegador):
//   - invite:        invita a un nuevo administrador por correo
//   - resend:        reenvía la invitación / enlace de acceso
//   - set_active:    activa o desactiva una cuenta (bloquea el inicio de sesión)
// Solo puede invocarla un superadministrador activo.
// Despliegue:  supabase functions deploy admin-users
// =====================================================================
import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ORIGIN = Deno.env.get("ALLOWED_ORIGIN") ?? "*";
const ALLOWED_DOMAINS = (Deno.env.get("ALLOWED_EMAIL_DOMAINS") ?? "")
  .split(",").map((d) => d.trim().toLowerCase()).filter(Boolean);
const ROLES = ["superadmin", "admin", "director"];

const cors = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // 1. Identificar a quien llama
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth?.user) return json({ error: "Sesión no válida" }, 401);
  const caller = auth.user;

  const { data: me } = await admin.from("profiles")
    .select("role, active, email").eq("id", caller.id).single();
  if (!me?.active || me.role !== "superadmin") {
    return json({ error: "Solo un superadministrador puede gestionar cuentas" }, 403);
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Solicitud inválida" }, 400); }

  const log = (action: string, entityId: string, summary: string, changes: unknown = null) =>
    admin.from("activity_log").insert({
      actor_id: caller.id, actor_email: me.email, action, entity: "profiles",
      entity_id: entityId, summary, changes,
    });

  try {
    switch (body.action) {
      case "invite": {
        const email = String(body.email ?? "").trim().toLowerCase();
        const fullName = String(body.full_name ?? "").trim();
        const role = String(body.role ?? "director");
        const schoolId = body.school_id ? Number(body.school_id) : null;
        const redirectTo = body.redirect_to ? String(body.redirect_to) : undefined;

        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Correo inválido" }, 400);
        if (!ROLES.includes(role)) return json({ error: "Rol inválido" }, 400);
        if (ALLOWED_DOMAINS.length && !ALLOWED_DOMAINS.includes(email.split("@")[1])) {
          return json({ error: `Solo se permiten correos de: ${ALLOWED_DOMAINS.join(", ")}` }, 400);
        }

        const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
          data: { full_name: fullName }, redirectTo,
        });
        if (error) {
          const msg = /already|registered|exists/i.test(error.message)
            ? "Ya existe una cuenta con ese correo" : error.message;
          return json({ error: msg }, 400);
        }
        const { error: pErr } = await admin.from("profiles").upsert({
          id: data.user.id, email, full_name: fullName, role, school_id: schoolId,
          active: true, invited_by: caller.id,
        });
        if (pErr) return json({ error: pErr.message }, 400);
        await log("invite", data.user.id, `Invitación enviada a ${email}`, { role, school_id: schoolId });
        return json({ ok: true, user_id: data.user.id });
      }

      case "resend": {
        const userId = String(body.user_id ?? "");
        const redirectTo = body.redirect_to ? String(body.redirect_to) : undefined;
        const { data: target } = await admin.auth.admin.getUserById(userId);
        if (!target?.user?.email) return json({ error: "Usuario no encontrado" }, 404);
        const email = target.user.email;
        if (!target.user.last_sign_in_at) {
          // Nunca ha entrado: se reenvía la invitación
          const { error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
          if (error) return json({ error: error.message }, 400);
        } else {
          // Ya tiene contraseña: se envía enlace para restablecerla
          const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!);
          const { error } = await anon.auth.resetPasswordForEmail(email, { redirectTo });
          if (error) return json({ error: error.message }, 400);
        }
        await log("resend", userId, `Enlace de acceso enviado a ${email}`);
        return json({ ok: true });
      }

      case "set_active": {
        const userId = String(body.user_id ?? "");
        const active = Boolean(body.active);
        if (userId === caller.id && !active) return json({ error: "No puedes desactivar tu propia cuenta" }, 400);
        const { error: pErr } = await admin.from("profiles").update({ active }).eq("id", userId);
        if (pErr) return json({ error: pErr.message }, 400);
        const { error } = await admin.auth.admin.updateUserById(userId, {
          ban_duration: active ? "none" : "876000h",
        });
        if (error) return json({ error: error.message }, 400);
        await log(active ? "activate" : "deactivate", userId, active ? "Cuenta activada" : "Cuenta desactivada");
        return json({ ok: true });
      }

      default:
        return json({ error: "Acción no reconocida" }, 400);
    }
  } catch (e) {
    return json({ error: (e as Error).message ?? "Error inesperado" }, 500);
  }
});
