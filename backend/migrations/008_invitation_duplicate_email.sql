-- Aceptar una invitación con un correo que ya tiene cuenta no debe tumbar la petición con un error
-- de base de datos sin atrapar: se revisa antes de insertar y se devuelve un motivo explícito.
DROP FUNCTION auth_accept_invitation(text, text);

CREATE FUNCTION auth_accept_invitation(p_token_hash text, p_password_hash text)
RETURNS TABLE(user_id uuid, company_id uuid, status text) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv invitation%ROWTYPE; uid uuid;
BEGIN
  SELECT * INTO inv FROM invitation WHERE token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND OR inv.accepted_at IS NOT NULL OR inv.expires_at < now() THEN
    RETURN QUERY SELECT NULL::uuid, NULL::uuid, 'invalid'::text; RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM app_user WHERE email = lower(inv.email)) THEN
    RETURN QUERY SELECT NULL::uuid, NULL::uuid, 'duplicate_email'::text; RETURN;
  END IF;
  INSERT INTO app_user(company_id, email, password_hash, role)
    VALUES (inv.company_id, lower(inv.email), p_password_hash, 'company_user') RETURNING id INTO uid;
  UPDATE invitation SET accepted_at = now() WHERE id = inv.id;
  UPDATE company SET status = 'active' WHERE id = inv.company_id;
  INSERT INTO audit_log(company_id, actor_id, action, entity, entity_id)
    VALUES (inv.company_id, uid, 'invitation.accepted', 'invitation', inv.id::text);
  RETURN QUERY SELECT uid, inv.company_id, 'ok'::text;
END $$;

REVOKE ALL ON FUNCTION auth_accept_invitation FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_accept_invitation TO ruta_app;
