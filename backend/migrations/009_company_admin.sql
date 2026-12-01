-- Feature 01 (complemento): el consultor puede desactivar una empresa (reversible, no borra nada) y
-- generar un enlace para que una persona cambie su contraseña (igual al patrón de invitaciones: el
-- consultor nunca ve ni define la contraseña real).

ALTER TABLE company DROP CONSTRAINT company_status_check;
ALTER TABLE company ADD CONSTRAINT company_status_check CHECK (status IN ('invited','active','disabled'));

-- Login necesita saber si la empresa del usuario está desactivada; se recrea porque RETURNS TABLE no admite
-- agregar columnas con CREATE OR REPLACE.
DROP FUNCTION auth_get_user(text);
CREATE FUNCTION auth_get_user(p_email text)
RETURNS TABLE(id uuid, company_id uuid, email text, password_hash text, role text, company_status text)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS
  $$ SELECT u.id, u.company_id, u.email, u.password_hash, u.role, c.status
     FROM app_user u LEFT JOIN company c ON c.id = u.company_id WHERE u.email = lower(p_email) $$;
REVOKE ALL ON FUNCTION auth_get_user FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_get_user TO ruta_app;

CREATE TABLE password_reset (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_user(id),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE password_reset ENABLE ROW LEVEL SECURITY;
-- Solo el consultor genera enlaces (misma política que invitation); consumirlo es anónimo vía SECURITY DEFINER.
CREATE POLICY pr_all ON password_reset FOR ALL USING (app_is_consultant()) WITH CHECK (app_is_consultant());
GRANT SELECT, INSERT ON password_reset TO ruta_app;

CREATE FUNCTION auth_reset_password(p_token_hash text, p_password_hash text)
RETURNS TABLE(user_id uuid, company_id uuid, role text, status text) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pr password_reset%ROWTYPE; u app_user%ROWTYPE;
BEGIN
  SELECT * INTO pr FROM password_reset WHERE token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND OR pr.used_at IS NOT NULL OR pr.expires_at < now() THEN
    RETURN QUERY SELECT NULL::uuid, NULL::uuid, NULL::text, 'invalid'::text; RETURN;
  END IF;
  UPDATE app_user SET password_hash = p_password_hash WHERE id = pr.user_id RETURNING * INTO u;
  UPDATE password_reset SET used_at = now() WHERE id = pr.id;
  INSERT INTO audit_log(company_id, actor_id, action, entity, entity_id)
    VALUES (u.company_id, u.id, 'password.reset', 'app_user', u.id::text);
  RETURN QUERY SELECT u.id, u.company_id, u.role, 'ok'::text;
END $$;
REVOKE ALL ON FUNCTION auth_reset_password FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_reset_password TO ruta_app;
