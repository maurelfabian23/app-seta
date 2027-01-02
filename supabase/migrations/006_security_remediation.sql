-- =============================================================================
-- SETA Aragua (app-seta) - Remediación Integral de Seguridad
-- Migración: 006_security_remediation.sql
--
-- Cubre:
--   CRIT-01: Código de activación criptográfico para expedientes in-situ
--   CRIT-02: Buckets Storage privados (kyc_documents, payment_receipts) + RLS por propietario
--   ALTO-04: Segregación de roles (admin vs cobrador vs fiscal) + validación de autoliquidaciones
--   MED-01 : Bloqueo real de cuentas is_active = false en get_my_taxpayer_id() y políticas RLS
--   MED-02 : Protección de columnas de identidad + reinicio automático de is_verified en cambios KYC
--   MED-03 : Alcance restringido de sync_expired_obligations() para contribuyentes
--   MED-05 : Firma HMAC-SHA256 verificable para códigos QR fiscales
--   BAJO-04: Trigger de auditoría en public.inspections
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. COLUMNAS DE ACTIVACIÓN IN-SITU Y SECRETOS INTERNOS DEL SISTEMA
-- -----------------------------------------------------------------------------

ALTER TABLE public.taxpayers
  ADD COLUMN IF NOT EXISTS insitu_claim_code_hash text,
  ADD COLUMN IF NOT EXISTS insitu_claim_expires_at timestamptz;

-- Tabla privada para secretos criptográficos internos (sin políticas para anon/authenticated)
CREATE TABLE IF NOT EXISTS public.system_secrets (
  key text PRIMARY KEY,
  secret_value text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.system_secrets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.system_secrets FROM PUBLIC, anon, authenticated;

INSERT INTO public.system_secrets (key, secret_value)
VALUES ('qr_hmac_secret', encode(gen_random_bytes(32), 'hex'))
ON CONFLICT (key) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. FUNCIONES AUXILIARES DE SEGURIDAD (MED-01, ALTO-04)
-- -----------------------------------------------------------------------------

-- Solo retorna taxpayer_id si la cuenta está activa (bloquea JWTs vigentes de usuarios desactivados)
CREATE OR REPLACE FUNCTION public.get_my_taxpayer_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT id
  FROM public.taxpayers
  WHERE auth_user_id = (select auth.uid())
    AND is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_collector_or_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (SELECT role IN ('admin', 'cobrador') AND is_active = true
     FROM public.taxpayers WHERE auth_user_id = (select auth.uid()) LIMIT 1),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.get_my_taxpayer_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_taxpayer_id() TO authenticated;

REVOKE ALL ON FUNCTION public.is_collector_or_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_collector_or_admin() TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. ENDURECIMIENTO DE POLÍTICAS RLS (MED-01, ALTO-04)
-- -----------------------------------------------------------------------------

-- taxpayers: bloquear UPDATE directo si la cuenta está desactivada
DROP POLICY IF EXISTS "taxpayers_update_own_or_admin" ON public.taxpayers;
CREATE POLICY "taxpayers_update_own_or_admin" ON public.taxpayers
  FOR UPDATE TO authenticated
  USING (
    (auth_user_id = (select auth.uid()) AND public.is_my_account_active())
    OR public.is_admin()
  )
  WITH CHECK (
    (auth_user_id = (select auth.uid()) AND public.is_my_account_active())
    OR public.is_admin()
  );

-- notifications: exigir cuenta activa para marcar como leídas
DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = public.get_my_taxpayer_id())
  WITH CHECK (user_id = public.get_my_taxpayer_id());

-- obligations: solo admin puede eliminar obligaciones (fiscal/cobrador no pueden borrar)
DROP POLICY IF EXISTS "obligations_staff_delete" ON public.obligations;
DROP POLICY IF EXISTS "obligations_admin_delete" ON public.obligations;
CREATE POLICY "obligations_admin_delete" ON public.obligations
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. PROTECCIÓN DE COLUMNAS DE IDENTIDAD Y REINICIO KYC (MED-02)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.guard_taxpayer_protected_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin', 'service_role') OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.tax_status IS DISTINCT FROM OLD.tax_status
     OR NEW.is_verified IS DISTINCT FROM OLD.is_verified
     OR NEW.is_active IS DISTINCT FROM OLD.is_active
     OR NEW.credit_balance IS DISTINCT FROM OLD.credit_balance
     OR NEW.assigned_debt IS DISTINCT FROM OLD.assigned_debt
     OR NEW.doc_type IS DISTINCT FROM OLD.doc_type
     OR NEW.doc_number IS DISTINCT FROM OLD.doc_number
     OR NEW.person_type IS DISTINCT FROM OLD.person_type
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.badge_number IS DISTINCT FROM OLD.badge_number
     OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
     OR NEW.insitu_claim_code_hash IS DISTINCT FROM OLD.insitu_claim_code_hash
     OR NEW.insitu_claim_expires_at IS DISTINCT FROM OLD.insitu_claim_expires_at THEN
    RAISE EXCEPTION 'No tienes permisos para modificar campos protegidos o de identidad en tu perfil tributario.';
  END IF;

  -- Si un contribuyente ya verificado modifica datos críticos KYC, reiniciar verificación
  IF OLD.is_verified = true AND (
       NEW.full_name IS DISTINCT FROM OLD.full_name
       OR NEW.razon_social IS DISTINCT FROM OLD.razon_social
       OR NEW.rif_document_url IS DISTINCT FROM OLD.rif_document_url
       OR NEW.representante_legal IS DISTINCT FROM OLD.representante_legal
       OR NEW.cedula_representante IS DISTINCT FROM OLD.cedula_representante
     ) THEN
    NEW.is_verified := false;
  END IF;

  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. STORAGE PRIVADO CON AISLAMIENTO POR PROPIETARIO (CRIT-02)
-- -----------------------------------------------------------------------------

UPDATE storage.buckets
SET public = false,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
WHERE id IN ('payment_receipts', 'kyc_documents');

DROP POLICY IF EXISTS "receipts_select" ON storage.objects;
DROP POLICY IF EXISTS "receipts_insert" ON storage.objects;
DROP POLICY IF EXISTS "receipts_update" ON storage.objects;
DROP POLICY IF EXISTS "storage_docs_select_owner_or_staff" ON storage.objects;
DROP POLICY IF EXISTS "storage_docs_insert_owner_or_staff" ON storage.objects;
DROP POLICY IF EXISTS "storage_kyc_update_owner_or_admin" ON storage.objects;
DROP POLICY IF EXISTS "storage_docs_delete_admin_only" ON storage.objects;

CREATE POLICY "storage_docs_select_owner_or_staff" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('payment_receipts', 'kyc_documents')
    AND (
      (storage.foldername(name))[1] = (select auth.uid())::text
      OR public.is_staff()
    )
  );

CREATE POLICY "storage_docs_insert_owner_or_staff" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('payment_receipts', 'kyc_documents')
    AND (
      ((storage.foldername(name))[1] = (select auth.uid())::text AND public.is_my_account_active())
      OR public.is_staff()
    )
  );

CREATE POLICY "storage_kyc_update_owner_or_admin" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'kyc_documents'
    AND (
      ((storage.foldername(name))[1] = (select auth.uid())::text AND public.is_my_account_active())
      OR public.is_admin()
    )
  )
  WITH CHECK (
    bucket_id = 'kyc_documents'
    AND (
      ((storage.foldername(name))[1] = (select auth.uid())::text AND public.is_my_account_active())
      OR public.is_admin()
    )
  );

CREATE POLICY "storage_docs_delete_admin_only" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('payment_receipts', 'kyc_documents')
    AND public.is_admin()
  );

-- -----------------------------------------------------------------------------
-- 6. ACTIVACIÓN SEGURA DE EXPEDIENTES IN-SITU (CRIT-01)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_insitu_taxpayer(
  p_doc_type text,
  p_doc_number text,
  p_full_name text,
  p_phone_area_code text,
  p_phone_number text,
  p_municipio text,
  p_parroquia text,
  p_direccion_fiscal text,
  p_email text DEFAULT NULL,
  p_representante_legal text DEFAULT NULL,
  p_cedula_representante text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_doc_type text := upper(trim(COALESCE(p_doc_type, 'V')));
  v_doc_number text := regexp_replace(COALESCE(p_doc_number, ''), '[^0-9]', '', 'g');
  v_area text := regexp_replace(COALESCE(p_phone_area_code, ''), '[^0-9]', '', 'g');
  v_phone text := regexp_replace(COALESCE(p_phone_number, ''), '[^0-9]', '', 'g');
  v_person_type text;
  v_new_id uuid;
  v_raw_hex text;
  v_claim_code text;
  v_expires_at timestamptz := now() + interval '30 days';
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acceso denegado.';
  END IF;

  IF v_doc_type NOT IN ('V', 'E', 'P', 'J', 'G', 'C') THEN
    RAISE EXCEPTION 'Tipo de documento inválido.';
  END IF;
  IF v_doc_number !~ '^\d{6,10}$' THEN
    RAISE EXCEPTION 'El número de documento debe tener entre 6 y 10 dígitos.';
  END IF;
  IF char_length(trim(COALESCE(p_full_name, ''))) < 3 THEN
    RAISE EXCEPTION 'El nombre o razón social debe tener al menos 3 caracteres.';
  END IF;
  IF v_area !~ '^\d{4}$' OR v_phone !~ '^\d{7,10}$' THEN
    RAISE EXCEPTION 'Teléfono inválido: requiere código de área (4 dígitos) y número (7 a 10 dígitos).';
  END IF;
  IF char_length(trim(COALESCE(p_direccion_fiscal, ''))) < 10 THEN
    RAISE EXCEPTION 'El domicilio fiscal debe tener al menos 10 caracteres.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.taxpayers WHERE doc_type = v_doc_type AND doc_number = v_doc_number) THEN
    RAISE EXCEPTION 'Ya existe un contribuyente registrado con %-%', v_doc_type, v_doc_number;
  END IF;

  v_person_type := CASE WHEN v_doc_type IN ('J', 'G', 'C') THEN 'juridico' ELSE 'natural' END;
  v_raw_hex := upper(encode(gen_random_bytes(4), 'hex'));
  v_claim_code := 'SETA-' || substr(v_raw_hex, 1, 4) || '-' || substr(v_raw_hex, 5, 4);

  INSERT INTO public.taxpayers (
    auth_user_id, email, full_name, razon_social, person_type,
    doc_type, doc_number, phone_area_code, phone_number,
    role, tax_status, is_active, is_verified, ritea_completed,
    municipio, parroquia, direccion_fiscal,
    representante_legal, cedula_representante,
    insitu_claim_code_hash, insitu_claim_expires_at
  ) VALUES (
    NULL,
    NULLIF(lower(trim(COALESCE(p_email, ''))), ''),
    trim(p_full_name),
    trim(p_full_name),
    v_person_type,
    v_doc_type,
    v_doc_number,
    v_area,
    v_phone,
    'contribuyente',
    'solvente',
    true,
    false,
    false,
    COALESCE(NULLIF(trim(p_municipio), ''), 'Girardot (Maracay)'),
    NULLIF(trim(COALESCE(p_parroquia, '')), ''),
    trim(p_direccion_fiscal),
    NULLIF(trim(COALESCE(p_representante_legal, '')), ''),
    NULLIF(regexp_replace(COALESCE(p_cedula_representante, ''), '[^0-9]', '', 'g'), ''),
    crypt(v_claim_code, gen_salt('bf')),
    v_expires_at
  ) RETURNING id INTO v_new_id;

  RETURN jsonb_build_object(
    'id', v_new_id,
    'doc', v_doc_type || '-' || v_doc_number,
    'full_name', trim(p_full_name),
    'claim_code', v_claim_code,
    'claim_expires_at', v_expires_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.regenerate_insitu_claim_code(p_taxpayer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_raw_hex text;
  v_claim_code text;
  v_expires_at timestamptz := now() + interval '30 days';
  v_tp record;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: solo el administrador puede regenerar códigos de activación.';
  END IF;

  SELECT id, full_name, doc_type, doc_number, auth_user_id
    INTO v_tp
  FROM public.taxpayers
  WHERE id = p_taxpayer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contribuyente no encontrado.';
  END IF;
  IF v_tp.auth_user_id IS NOT NULL THEN
    RAISE EXCEPTION 'Este contribuyente ya posee una cuenta vinculada.';
  END IF;

  v_raw_hex := upper(encode(gen_random_bytes(4), 'hex'));
  v_claim_code := 'SETA-' || substr(v_raw_hex, 1, 4) || '-' || substr(v_raw_hex, 5, 4);

  UPDATE public.taxpayers
  SET insitu_claim_code_hash = crypt(v_claim_code, gen_salt('bf')),
      insitu_claim_expires_at = v_expires_at,
      updated_at = now()
  WHERE id = p_taxpayer_id;

  RETURN jsonb_build_object(
    'id', v_tp.id,
    'doc', v_tp.doc_type || '-' || v_tp.doc_number,
    'full_name', v_tp.full_name,
    'claim_code', v_claim_code,
    'claim_expires_at', v_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.regenerate_insitu_claim_code(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.regenerate_insitu_claim_code(uuid) TO authenticated;

-- Trigger de vinculación protegida por código de activación
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_doc_type text := upper(COALESCE(NULLIF(v_meta->>'doc_type', ''), 'V'));
  v_doc_number text := regexp_replace(COALESCE(NULLIF(v_meta->>'doc_number', ''), lpad((abs(hashtext(NEW.id::text)) % 89999999 + 10000000)::text, 8, '0')), '[^0-9]', '', 'g');
  v_area_code text := regexp_replace(COALESCE(NULLIF(v_meta->>'phone_area_code', ''), '0412'), '[^0-9]', '', 'g');
  v_phone text := regexp_replace(COALESCE(NULLIF(v_meta->>'phone_number', ''), '0000000'), '[^0-9]', '', 'g');
  v_name text := trim(COALESCE(NULLIF(v_meta->>'full_name', ''), NULLIF(v_meta->>'name', ''), split_part(COALESCE(NEW.email, 'Contribuyente'), '@', 1)));
  v_address text := trim(COALESCE(NULLIF(v_meta->>'direccion_fiscal', ''), 'Maracay, Estado Aragua'));
  v_municipio text := trim(COALESCE(NULLIF(v_meta->>'municipio', ''), 'Girardot (Maracay)'));
  v_claim_code text := upper(trim(COALESCE(v_meta->>'claim_code', '')));
  v_person_type text;
  v_existing record;
BEGIN
  IF v_doc_type NOT IN ('V', 'E', 'P', 'J', 'G', 'C') THEN
    v_doc_type := 'V';
  END IF;

  IF char_length(v_doc_number) < 6 OR char_length(v_doc_number) > 10 THEN
    v_doc_number := lpad((abs(hashtext(NEW.id::text)) % 89999999 + 10000000)::text, 8, '0');
  END IF;

  IF char_length(v_area_code) <> 4 THEN
    v_area_code := '0412';
  END IF;

  IF char_length(v_phone) < 7 THEN
    v_phone := '0000000';
  END IF;

  IF char_length(v_name) < 3 THEN
    v_name := 'Contribuyente SETA';
  END IF;

  IF char_length(v_address) < 10 THEN
    v_address := 'Maracay, Estado Aragua';
  END IF;

  v_person_type := CASE WHEN v_doc_type IN ('J', 'G', 'C') THEN 'juridico' ELSE 'natural' END;

  SELECT id, auth_user_id, insitu_claim_code_hash, insitu_claim_expires_at
    INTO v_existing
  FROM public.taxpayers
  WHERE doc_type = v_doc_type
    AND doc_number = v_doc_number
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.auth_user_id IS NOT NULL THEN
      RAISE EXCEPTION 'Este documento ya se encuentra vinculado a una cuenta registrada.';
    END IF;

    -- Exigir código de activación válido para vincular un expediente in-situ
    IF v_claim_code = ''
       OR v_existing.insitu_claim_code_hash IS NULL
       OR v_existing.insitu_claim_expires_at IS NULL
       OR v_existing.insitu_claim_expires_at < now()
       OR crypt(v_claim_code, v_existing.insitu_claim_code_hash) <> v_existing.insitu_claim_code_hash THEN
      RAISE EXCEPTION 'Este documento corresponde a un expediente registrado in situ. Solicita tu código de activación en SETA para vincular tu cuenta.';
    END IF;

    UPDATE public.taxpayers
    SET auth_user_id = NEW.id,
        email = lower(NEW.email),
        insitu_claim_code_hash = NULL,
        insitu_claim_expires_at = NULL,
        terms_accepted_at = now(),
        updated_at = now()
    WHERE id = v_existing.id;

    RETURN NEW;
  END IF;

  INSERT INTO public.taxpayers (
    auth_user_id, email, full_name, razon_social, person_type,
    doc_type, doc_number, phone_area_code, phone_number,
    role, tax_status, is_active, is_verified, ritea_completed,
    municipio, direccion_fiscal, terms_accepted_at
  ) VALUES (
    NEW.id,
    lower(NEW.email),
    v_name,
    v_name,
    v_person_type,
    v_doc_type,
    v_doc_number,
    v_area_code,
    v_phone,
    'contribuyente',
    'deudor',
    true,
    false,
    false,
    v_municipio,
    v_address,
    now()
  )
  ON CONFLICT (auth_user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- Dejar de exponer can_link_insitu en el RPC anónimo (evita enumeración de objetivos in-situ)
CREATE OR REPLACE FUNCTION public.check_registration_availability(
  p_email text,
  p_doc_type text,
  p_doc_number text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email text := lower(trim(COALESCE(p_email, '')));
  v_doc_type text := upper(trim(COALESCE(p_doc_type, 'V')));
  v_doc_number text := regexp_replace(COALESCE(p_doc_number, ''), '[^0-9]', '', 'g');
  v_email_taken boolean := false;
  v_doc_taken boolean := false;
BEGIN
  IF v_email <> '' THEN
    SELECT EXISTS (
      SELECT 1 FROM auth.users WHERE lower(email) = v_email
      UNION ALL
      SELECT 1 FROM public.taxpayers WHERE lower(email) = v_email
    ) INTO v_email_taken;
  END IF;

  IF v_doc_number <> '' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.taxpayers
      WHERE doc_type = v_doc_type
        AND doc_number = v_doc_number
        AND auth_user_id IS NOT NULL
    ) INTO v_doc_taken;
  END IF;

  RETURN jsonb_build_object(
    'email_taken', v_email_taken,
    'doc_taken', v_doc_taken,
    'can_link_insitu', false,
    'available', (NOT v_email_taken AND NOT v_doc_taken)
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. SEGREGACIÓN DE ROLES Y VALIDACIÓN EN SERVIDOR DE PAGOS (ALTO-04)
-- -----------------------------------------------------------------------------

-- Helper interno de aprobación (solo invocable desde RPCs autorizados, no desde clientes)
CREATE OR REPLACE FUNCTION public._aprobar_pago_interno(
  p_payment_id uuid,
  p_reviewer_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_payment record;
  v_obligation record;
  v_remaining numeric(14,2);
  v_applied numeric(14,2);
  v_overpayment numeric(14,2);
  v_new_paid numeric(14,2);
  v_new_obl_status text;
  v_serial text;
  v_new_credit_balance numeric(14,2);
BEGIN
  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pago no encontrado.';
  END IF;

  IF v_payment.status <> 'pending' THEN
    RAISE EXCEPTION 'Este pago ya fue procesado anteriormente (estado actual: %).', v_payment.status;
  END IF;

  SELECT * INTO v_obligation
  FROM public.obligations
  WHERE id = v_payment.obligation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Obligación asociada no encontrada.';
  END IF;

  v_remaining := GREATEST(0, v_obligation.amount - v_obligation.paid_amount);
  v_applied := LEAST(v_payment.amount, v_remaining);
  v_overpayment := GREATEST(0, v_payment.amount - v_remaining);
  v_new_paid := v_obligation.paid_amount + v_applied;
  v_new_obl_status := CASE WHEN v_new_paid >= v_obligation.amount THEN 'paid' ELSE 'partial' END;

  v_serial := 'SETA-COMP-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));

  UPDATE public.payments
  SET status = 'approved',
      reviewed_by = p_reviewer_id,
      reviewed_at = now(),
      receipt_serial = v_serial,
      credit_generated = v_overpayment
  WHERE id = p_payment_id;

  UPDATE public.obligations
  SET paid_amount = v_new_paid,
      status = v_new_obl_status,
      updated_at = now()
  WHERE id = v_obligation.id;

  IF v_overpayment > 0 THEN
    INSERT INTO public.taxpayer_credits (
      taxpayer_id, source_payment_id, applied_obligation_id,
      amount, movement_type, notes, created_by
    ) VALUES (
      v_payment.taxpayer_id, v_payment.id, v_obligation.id,
      v_overpayment, 'credit',
      'Excedente automático del pago Ref. ' || v_payment.reference_number || ' sobre obligación ' || v_obligation.planilla_code,
      p_reviewer_id
    );

    UPDATE public.taxpayers
    SET credit_balance = credit_balance + v_overpayment,
        updated_at = now()
    WHERE id = v_payment.taxpayer_id
    RETURNING credit_balance INTO v_new_credit_balance;
  ELSE
    SELECT credit_balance INTO v_new_credit_balance
    FROM public.taxpayers WHERE id = v_payment.taxpayer_id;
  END IF;

  PERFORM public.recalculate_taxpayer_status(v_payment.taxpayer_id);

  INSERT INTO public.notifications (
    user_id, title, body, type, target_route, target_id, metadata
  ) VALUES (
    v_payment.taxpayer_id,
    CASE WHEN v_overpayment > 0
         THEN 'Pago Aprobado + Saldo a Favor Acreditado'
         ELSE 'Pago Aprobado - Comprobante Emitido' END,
    'Tu pago Ref. ' || v_payment.reference_number || ' (Bs. ' || to_char(v_payment.amount, 'FM999999990.00') || ') fue conciliado. Comprobante: ' || v_serial ||
    CASE WHEN v_overpayment > 0
         THEN '. Excedente acreditado como saldo a favor: Bs. ' || to_char(v_overpayment, 'FM999999990.00')
         ELSE '' END,
    'payment_status',
    '/(contribuyente)/comprobantes',
    v_payment.id::text,
    jsonb_build_object(
      'receipt_serial', v_serial,
      'obligation_id', v_obligation.id,
      'credit_generated', v_overpayment
    )
  );

  RETURN jsonb_build_object(
    'payment_id', p_payment_id,
    'obligation_id', v_obligation.id,
    'obligation_status', v_new_obl_status,
    'receipt_serial', v_serial,
    'applied_amount', v_applied,
    'credit_generated', v_overpayment,
    'new_credit_balance', COALESCE(v_new_credit_balance, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public._aprobar_pago_interno(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Conciliación bancaria: EXCLUSIVA para administradores activos
CREATE OR REPLACE FUNCTION public.aprobar_pago_transaccional(
  p_payment_id uuid,
  p_admin_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := public.get_my_taxpayer_id();
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: solo administradores activos pueden aprobar pagos.';
  END IF;

  RETURN public._aprobar_pago_interno(p_payment_id, COALESCE(v_caller_id, p_admin_id));
END;
$$;

CREATE OR REPLACE FUNCTION public.rechazar_pago_transaccional(
  p_payment_id uuid,
  p_reason text DEFAULT 'Comprobante no conciliado con el banco.'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := public.get_my_taxpayer_id();
  v_payment record;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: solo administradores activos pueden rechazar pagos.';
  END IF;

  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pago no encontrado.';
  END IF;
  IF v_payment.status <> 'pending' THEN
    RAISE EXCEPTION 'Este pago ya fue procesado (estado: %).', v_payment.status;
  END IF;

  UPDATE public.payments
  SET status = 'rejected',
      rejection_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Comprobante rechazado en conciliación.'),
      reviewed_by = v_caller_id,
      reviewed_at = now()
  WHERE id = p_payment_id;

  INSERT INTO public.notifications (
    user_id, title, body, type, target_route, target_id
  ) VALUES (
    v_payment.taxpayer_id,
    'Pago Rechazado en Conciliación',
    'Tu pago Ref. ' || v_payment.reference_number || ' fue rechazado. Motivo: ' || COALESCE(NULLIF(trim(p_reason), ''), 'Revisar comprobante.'),
    'payment_status',
    '/(contribuyente)/mis-obligaciones',
    v_payment.obligation_id::text
  );

  RETURN jsonb_build_object('payment_id', p_payment_id, 'status', 'rejected');
END;
$$;

-- Registrar pago con validación estricta en servidor para contribuyentes y cobro in-situ solo admin/cobrador
CREATE OR REPLACE FUNCTION public.registrar_pago_completo(
  p_taxpayer_id uuid,
  p_obligation_id uuid DEFAULT NULL,
  p_catalog_item_id uuid DEFAULT NULL,
  p_tax_type text DEFAULT 'tfr',
  p_category text DEFAULT 'tfr',
  p_concept text DEFAULT 'Autoliquidación Tributaria',
  p_amount numeric DEFAULT 0,
  p_payment_method text DEFAULT 'pago_movil',
  p_bank_code text DEFAULT '0102',
  p_reference_number text DEFAULT '',
  p_payment_date date DEFAULT CURRENT_DATE,
  p_receipt_url text DEFAULT NULL,
  p_offline_reference text DEFAULT NULL,
  p_approve_insitu boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := public.get_my_taxpayer_id();
  v_is_staff boolean := public.is_staff();
  v_can_approve_insitu boolean := public.is_collector_or_admin();
  v_obl_id uuid := p_obligation_id;
  v_obl record;
  v_cat record;
  v_pending_sum numeric(14,2) := 0;
  v_effective_remaining numeric(14,2);
  v_payment_id uuid;
  v_approval_result jsonb := NULL;
  v_admin record;
  v_taxpayer_name text;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión con una cuenta activa para registrar pagos.';
  END IF;

  IF NOT v_is_staff AND p_taxpayer_id <> v_caller_id THEN
    RAISE EXCEPTION 'No tienes permisos para registrar pagos de otro contribuyente.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 100000000 THEN
    RAISE EXCEPTION 'El monto del pago debe estar entre Bs. 0,01 y Bs. 100.000.000,00.';
  END IF;

  IF p_payment_method NOT IN ('pago_movil', 'transferencia', 'efectivo', 'pos', 'credito_fiscal') THEN
    RAISE EXCEPTION 'Método de pago inválido.';
  END IF;

  -- Validación estricta para contribuyentes (previene bypass de UI contra PostgREST)
  IF NOT v_is_staff THEN
    IF p_payment_method NOT IN ('pago_movil', 'transferencia') THEN
      RAISE EXCEPTION 'Solo se permite Pago Móvil o Transferencia bancaria para contribuyentes.';
    END IF;
    IF COALESCE(trim(p_bank_code), '') !~ '^\d{4}$' THEN
      RAISE EXCEPTION 'Código de banco emisor inválido (debe tener 4 dígitos).';
    END IF;
    IF COALESCE(trim(p_reference_number), '') !~ '^\d{6,20}$' THEN
      RAISE EXCEPTION 'La referencia bancaria debe tener entre 6 y 20 dígitos numéricos.';
    END IF;
    IF COALESCE(trim(p_receipt_url), '') = '' THEN
      RAISE EXCEPTION 'Debes adjuntar el comprobante bancario para registrar el pago.';
    END IF;
    IF p_approve_insitu = true THEN
      RAISE EXCEPTION 'No tienes permisos para auto-aprobar pagos.';
    END IF;
  END IF;

  IF p_approve_insitu = true AND NOT v_can_approve_insitu THEN
    RAISE EXCEPTION 'Solo administradores o cobradores autorizados pueden registrar cobros in situ.';
  END IF;

  -- Idempotencia para cola offline
  IF p_offline_reference IS NOT NULL AND trim(p_offline_reference) <> '' THEN
    SELECT id INTO v_payment_id FROM public.payments WHERE offline_reference = trim(p_offline_reference) LIMIT 1;
    IF v_payment_id IS NOT NULL THEN
      RETURN jsonb_build_object('payment_id', v_payment_id, 'already_synced', true);
    END IF;
  END IF;

  -- Validar duplicado de referencia bancaria activa
  IF p_payment_method IN ('pago_movil', 'transferencia', 'pos') AND trim(COALESCE(p_reference_number, '')) <> '' THEN
    IF EXISTS (
      SELECT 1 FROM public.payments
      WHERE reference_number = trim(p_reference_number)
        AND COALESCE(bank_code, '') = COALESCE(trim(p_bank_code), '')
        AND status IN ('pending', 'approved')
    ) THEN
      RAISE EXCEPTION 'La referencia bancaria % ya fue registrada previamente para este banco.', trim(p_reference_number);
    END IF;
  END IF;

  IF v_obl_id IS NOT NULL THEN
    SELECT * INTO v_obl FROM public.obligations WHERE id = v_obl_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'La obligación indicada no existe.';
    END IF;
    IF v_obl.taxpayer_id <> p_taxpayer_id THEN
      RAISE EXCEPTION 'La obligación no pertenece al contribuyente indicado.';
    END IF;
    IF v_obl.status = 'paid' THEN
      RAISE EXCEPTION 'Esta obligación ya se encuentra pagada y solvente.';
    END IF;

    SELECT COALESCE(SUM(amount), 0) INTO v_pending_sum
    FROM public.payments
    WHERE obligation_id = v_obl_id AND status = 'pending';

    v_effective_remaining := GREATEST(0, v_obl.amount - v_obl.paid_amount - v_pending_sum);
    IF v_effective_remaining <= 0 THEN
      RAISE EXCEPTION 'Esta obligación ya tiene pagos en revisión que cubren el 100%% del saldo pendiente.';
    END IF;
  ELSE
    -- Si referencia un concepto del catálogo, verificar que exista y esté activo
    IF p_catalog_item_id IS NOT NULL THEN
      SELECT * INTO v_cat FROM public.tax_catalog WHERE id = p_catalog_item_id AND is_active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'El concepto tributario seleccionado no está activo en el catálogo oficial.';
      END IF;
    END IF;

    INSERT INTO public.obligations (
      taxpayer_id, catalog_item_id, tax_type, category, concept,
      base_amount, late_fee_amount, amount, paid_amount, status,
      issued_at, due_date, created_by
    ) VALUES (
      p_taxpayer_id,
      p_catalog_item_id,
      COALESCE(v_cat.category, NULLIF(trim(p_tax_type), ''), 'tfr'),
      COALESCE(v_cat.category, NULLIF(trim(p_category), ''), 'tfr'),
      CASE WHEN char_length(trim(COALESCE(p_concept, ''))) >= 5 THEN left(trim(p_concept), 200) ELSE 'Autoliquidación Tributaria SETA' END,
      p_amount,
      0,
      p_amount,
      0,
      'pending',
      CURRENT_DATE,
      CURRENT_DATE + 15,
      v_caller_id
    ) RETURNING id INTO v_obl_id;
  END IF;

  INSERT INTO public.payments (
    obligation_id, taxpayer_id, payment_method, bank_code,
    reference_number, amount, payment_date, receipt_url,
    offline_reference, status
  ) VALUES (
    v_obl_id,
    p_taxpayer_id,
    p_payment_method,
    NULLIF(trim(COALESCE(p_bank_code, '')), ''),
    COALESCE(NULLIF(trim(p_reference_number), ''), 'INSITU-' || to_char(now(), 'YYYYMMDDHH24MISS')),
    p_amount,
    COALESCE(p_payment_date, CURRENT_DATE),
    p_receipt_url,
    NULLIF(trim(COALESCE(p_offline_reference, '')), ''),
    'pending'
  ) RETURNING id INTO v_payment_id;

  IF p_approve_insitu = true AND v_can_approve_insitu THEN
    v_approval_result := public._aprobar_pago_interno(v_payment_id, v_caller_id);
  ELSE
    SELECT full_name INTO v_taxpayer_name FROM public.taxpayers WHERE id = p_taxpayer_id;
    FOR v_admin IN SELECT id FROM public.taxpayers WHERE role = 'admin' AND is_active = true LOOP
      INSERT INTO public.notifications (user_id, title, body, type, target_route, target_id)
      VALUES (
        v_admin.id,
        'Nuevo Pago por Conciliar',
        COALESCE(v_taxpayer_name, 'Contribuyente') || ' registró un pago por Bs. ' || to_char(p_amount, 'FM999999990.00') || ' (Ref: ' || COALESCE(NULLIF(trim(p_reference_number), ''), 'N/A') || ').',
        'payment_status',
        '/(admin)/pagos',
        v_payment_id::text
      );
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'payment_id', v_payment_id,
    'obligation_id', v_obl_id,
    'status', CASE WHEN v_approval_result IS NOT NULL THEN 'approved' ELSE 'pending' END,
    'approval', v_approval_result
  );
END;
$$;

-- Reportes financieros consolidados: exclusivos para admin
CREATE OR REPLACE FUNCTION public.get_report_data(
  p_report_type text DEFAULT 'obligaciones',
  p_date_from date DEFAULT NULL,
  p_date_to date DEFAULT NULL,
  p_municipio text DEFAULT 'all',
  p_category text DEFAULT 'all',
  p_status text DEFAULT 'all',
  p_search text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_search text := lower(trim(COALESCE(p_search, '')));
  v_rows jsonb := '[]'::jsonb;
  v_total_amount numeric(14,2) := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: solo administradores pueden generar reportes consolidados.';
  END IF;

  IF p_report_type = 'pagos' THEN
    SELECT COALESCE(jsonb_agg(r), '[]'::jsonb), COALESCE(SUM(p.amount), 0)
      INTO v_rows, v_total_amount
    FROM public.payments p
    JOIN public.obligations o ON o.id = p.obligation_id
    JOIN public.taxpayers t ON t.id = p.taxpayer_id
    CROSS JOIN LATERAL (
      SELECT jsonb_build_object(
        'fecha', to_char(p.payment_date, 'DD/MM/YYYY'),
        'contribuyente', t.full_name,
        'documento', t.doc_type || '-' || t.doc_number,
        'municipio', t.municipio,
        'planilla', o.planilla_code,
        'categoria', o.category,
        'concepto', o.concept,
        'metodo', p.payment_method,
        'referencia', p.reference_number,
        'comprobante', COALESCE(p.receipt_serial, 'Pendiente'),
        'monto_bs', p.amount,
        'credito_generado', p.credit_generated,
        'estatus', p.status
      ) AS r
    ) lat
    WHERE (p_date_from IS NULL OR p.payment_date >= p_date_from)
      AND (p_date_to IS NULL OR p.payment_date <= p_date_to)
      AND (COALESCE(p_municipio, 'all') = 'all' OR t.municipio = p_municipio)
      AND (COALESCE(p_category, 'all') = 'all' OR o.category = p_category)
      AND (COALESCE(p_status, 'all') = 'all' OR p.status = p_status)
      AND (v_search = '' OR lower(t.full_name) LIKE '%' || v_search || '%' OR t.doc_number LIKE '%' || v_search || '%');

  ELSIF p_report_type = 'contribuyentes' THEN
    SELECT COALESCE(jsonb_agg(r), '[]'::jsonb), COALESCE(SUM(sub.deuda), 0)
      INTO v_rows, v_total_amount
    FROM (
      SELECT
        t.full_name,
        t.doc_type || '-' || t.doc_number AS documento,
        t.person_type,
        t.municipio,
        t.phone_area_code || '-' || t.phone_number AS telefono,
        t.tax_status,
        t.credit_balance,
        COALESCE(SUM(GREATEST(0, o.amount - o.paid_amount)), 0) + COALESCE(t.assigned_debt, 0) AS deuda,
        COUNT(o.id) AS obligaciones
      FROM public.taxpayers t
      LEFT JOIN public.obligations o ON o.taxpayer_id = t.id AND o.status IN ('pending', 'partial', 'expired')
      WHERE t.role = 'contribuyente'
        AND (COALESCE(p_municipio, 'all') = 'all' OR t.municipio = p_municipio)
        AND (COALESCE(p_status, 'all') = 'all' OR t.tax_status = p_status)
        AND (v_search = '' OR lower(t.full_name) LIKE '%' || v_search || '%' OR t.doc_number LIKE '%' || v_search || '%')
      GROUP BY t.id
      ORDER BY deuda DESC
    ) sub
    CROSS JOIN LATERAL (
      SELECT jsonb_build_object(
        'contribuyente', sub.full_name,
        'documento', sub.documento,
        'tipo_persona', sub.person_type,
        'municipio', sub.municipio,
        'telefono', sub.telefono,
        'estatus', sub.tax_status,
        'obligaciones_abiertas', sub.obligaciones,
        'saldo_favor_bs', sub.credit_balance,
        'deuda_total_bs', sub.deuda
      ) AS r
    ) lat;

  ELSE
    SELECT COALESCE(jsonb_agg(r), '[]'::jsonb), COALESCE(SUM(o.amount), 0)
      INTO v_rows, v_total_amount
    FROM public.obligations o
    JOIN public.taxpayers t ON t.id = o.taxpayer_id
    CROSS JOIN LATERAL (
      SELECT jsonb_build_object(
        'planilla', o.planilla_code,
        'emision', to_char(o.issued_at, 'DD/MM/YYYY'),
        'vencimiento', to_char(o.due_date, 'DD/MM/YYYY'),
        'contribuyente', t.full_name,
        'documento', t.doc_type || '-' || t.doc_number,
        'municipio', t.municipio,
        'categoria', o.category,
        'concepto', o.concept,
        'monto_bs', o.amount,
        'pagado_bs', o.paid_amount,
        'pendiente_bs', GREATEST(0, o.amount - o.paid_amount),
        'estatus', o.status
      ) AS r
    ) lat
    WHERE (p_date_from IS NULL OR o.issued_at >= p_date_from)
      AND (p_date_to IS NULL OR o.issued_at <= p_date_to)
      AND (COALESCE(p_municipio, 'all') = 'all' OR t.municipio = p_municipio)
      AND (COALESCE(p_category, 'all') = 'all' OR o.category = p_category)
      AND (COALESCE(p_status, 'all') = 'all' OR o.status = p_status)
      AND (v_search = '' OR lower(t.full_name) LIKE '%' || v_search || '%' OR t.doc_number LIKE '%' || v_search || '%');
  END IF;

  RETURN jsonb_build_object(
    'report_type', p_report_type,
    'count', jsonb_array_length(v_rows),
    'total_amount', v_total_amount,
    'rows', v_rows
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 8. ALCANCE SEGURO DE sync_expired_obligations() (MED-03)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.sync_expired_obligations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := public.get_my_taxpayer_id();
  v_is_staff boolean := public.is_staff();
  v_row record;
  v_count integer := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RETURN 0;
  END IF;

  FOR v_row IN
    UPDATE public.obligations
    SET status = 'expired', updated_at = now()
    WHERE status IN ('pending', 'partial')
      AND due_date < CURRENT_DATE
      AND (v_is_staff OR taxpayer_id = v_caller_id)
    RETURNING id, taxpayer_id, planilla_code, concept, due_date
  LOOP
    v_count := v_count + 1;
    INSERT INTO public.notifications (user_id, title, body, type, target_route, target_id)
    VALUES (
      v_row.taxpayer_id,
      'Obligación Tributaria Vencida',
      'La obligación ' || v_row.planilla_code || ' (' || v_row.concept || ') venció el ' || to_char(v_row.due_date, 'DD/MM/YYYY') || '. Regulariza tu pago o solicita convenio.',
      'tax_due',
      '/(contribuyente)/mis-obligaciones',
      v_row.id::text
    );
  END LOOP;

  RETURN v_count;
END;
$$;

-- -----------------------------------------------------------------------------
-- 9. FIRMA HMAC-SHA256 PARA CÓDIGO QR FISCAL (MED-05)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_my_signed_qr_token()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := public.get_my_taxpayer_id();
  v_tp record;
  v_secret text;
  v_exp bigint := extract(epoch FROM (now() + interval '24 hours'))::bigint;
  v_msg text;
  v_sig text;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión con una cuenta activa.';
  END IF;

  SELECT id, doc_type, doc_number, full_name, tax_status
    INTO v_tp
  FROM public.taxpayers
  WHERE id = v_caller_id;

  SELECT secret_value INTO v_secret
  FROM public.system_secrets
  WHERE key = 'qr_hmac_secret';

  v_msg := v_tp.id::text || '|' || v_tp.doc_type || '-' || v_tp.doc_number || '|' || v_exp::text;
  v_sig := encode(hmac(convert_to(v_msg, 'utf8'), convert_to(v_secret, 'utf8'), 'sha256'), 'hex');

  RETURN jsonb_build_object(
    'v', 2,
    'uid', v_tp.id,
    'doc', v_tp.doc_type || '-' || v_tp.doc_number,
    'exp', v_exp,
    'sig', v_sig
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_signed_qr_token() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_signed_qr_token() TO authenticated;

CREATE OR REPLACE FUNCTION public.verify_taxpayer_qr(p_identifier text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_raw text := trim(COALESCE(p_identifier, ''));
  v_parsed jsonb;
  v_uid text;
  v_doc text;
  v_exp bigint;
  v_sig text;
  v_secret text;
  v_expected_sig text;
  v_signature_verified boolean := false;
  v_tp record;
  v_unpaid_count int := 0;
  v_unpaid_total numeric(14,2) := 0;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acceso denegado: solo personal autorizado puede verificar QR.';
  END IF;

  -- Si es un payload JSON firmado (v=2), validar firma HMAC y expiración
  IF left(v_raw, 1) = '{' THEN
    BEGIN
      v_parsed := v_raw::jsonb;
    EXCEPTION WHEN others THEN
      v_parsed := NULL;
    END;

    IF v_parsed IS NOT NULL AND (v_parsed ? 'sig') AND (v_parsed ? 'uid') AND (v_parsed ? 'exp') THEN
      v_uid := v_parsed->>'uid';
      v_doc := COALESCE(v_parsed->>'doc', '');
      v_exp := NULLIF(v_parsed->>'exp', '')::bigint;
      v_sig := v_parsed->>'sig';

      IF v_exp IS NULL OR v_exp < extract(epoch FROM now())::bigint THEN
        RAISE EXCEPTION 'El código QR del contribuyente ha expirado. Solicita que actualice su pantalla.';
      END IF;

      SELECT secret_value INTO v_secret FROM public.system_secrets WHERE key = 'qr_hmac_secret';
      v_expected_sig := encode(
        hmac(convert_to(v_uid || '|' || v_doc || '|' || v_exp::text, 'utf8'), convert_to(v_secret, 'utf8'), 'sha256'),
        'hex'
      );

      IF v_sig <> v_expected_sig THEN
        RAISE EXCEPTION 'Firma de código QR inválida o alterada.';
      END IF;

      v_signature_verified := true;
      v_raw := v_uid;
    ELSIF v_parsed IS NOT NULL THEN
      v_raw := COALESCE(v_parsed->>'uid', v_parsed->>'id', v_parsed->>'doc', v_raw);
    END IF;
  END IF;

  IF v_raw ~ '^[0-9a-fA-F\-]{36}$' THEN
    SELECT * INTO v_tp FROM public.taxpayers
    WHERE id = v_raw::uuid OR auth_user_id = v_raw::uuid
    LIMIT 1;
  ELSE
    SELECT * INTO v_tp FROM public.taxpayers
    WHERE doc_number = regexp_replace(v_raw, '[^0-9]', '', 'g')
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COUNT(*), COALESCE(SUM(GREATEST(0, amount - paid_amount)), 0)
    INTO v_unpaid_count, v_unpaid_total
  FROM public.obligations
  WHERE taxpayer_id = v_tp.id AND status IN ('pending', 'partial', 'expired');

  RETURN (to_jsonb(v_tp) - 'insitu_claim_code_hash' - 'insitu_claim_expires_at' - 'expo_push_token')
    || jsonb_build_object(
      'unpaid_obligations_count', v_unpaid_count,
      'unpaid_obligations_total', v_unpaid_total,
      'qr_signature_verified', v_signature_verified
    );
END;
$$;

-- -----------------------------------------------------------------------------
-- 10. AUDITORÍA EN INSPECCIONES (BAJO-04) Y LIMPIEZA DE CAMPOS SENSIBLES
-- -----------------------------------------------------------------------------

DROP TRIGGER IF EXISTS trg_audit_inspections ON public.inspections;
CREATE TRIGGER trg_audit_inspections
AFTER INSERT OR UPDATE OR DELETE ON public.inspections
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

-- Asegurar que resolve_audit_json también oculte insitu_claim_code_hash
CREATE OR REPLACE FUNCTION public.resolve_audit_json(p_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result jsonb := COALESCE(p_data, '{}'::jsonb);
  v_val text;
  v_label text;
BEGIN
  IF p_data IS NULL THEN
    RETURN NULL;
  END IF;

  v_result := v_result - 'auth_user_id' - 'expo_push_token' - 'insitu_claim_code_hash';

  IF v_result ? 'taxpayer_id' AND (v_result->>'taxpayer_id') ~ '^[0-9a-fA-F\-]{36}$' THEN
    v_val := v_result->>'taxpayer_id';
    SELECT full_name || ' (' || doc_type || '-' || doc_number || ')' INTO v_label
    FROM public.taxpayers WHERE id = v_val::uuid LIMIT 1;
    IF v_label IS NOT NULL THEN
      v_result := (v_result - 'taxpayer_id') || jsonb_build_object('contribuyente', v_label);
    END IF;
  END IF;

  IF v_result ? 'obligation_id' AND (v_result->>'obligation_id') ~ '^[0-9a-fA-F\-]{36}$' THEN
    v_val := v_result->>'obligation_id';
    SELECT planilla_code || ' (' || concept || ')' INTO v_label
    FROM public.obligations WHERE id = v_val::uuid LIMIT 1;
    IF v_label IS NOT NULL THEN
      v_result := (v_result - 'obligation_id') || jsonb_build_object('obligacion', v_label);
    END IF;
  END IF;

  IF v_result ? 'applied_obligation_id' AND (v_result->>'applied_obligation_id') ~ '^[0-9a-fA-F\-]{36}$' THEN
    v_val := v_result->>'applied_obligation_id';
    SELECT planilla_code || ' (' || concept || ')' INTO v_label
    FROM public.obligations WHERE id = v_val::uuid LIMIT 1;
    IF v_label IS NOT NULL THEN
      v_result := (v_result - 'applied_obligation_id') || jsonb_build_object('obligacion_aplicada', v_label);
    END IF;
  END IF;

  IF v_result ? 'source_payment_id' AND (v_result->>'source_payment_id') ~ '^[0-9a-fA-F\-]{36}$' THEN
    v_val := v_result->>'source_payment_id';
    SELECT 'Ref. ' || reference_number || ' (Bs. ' || to_char(amount, 'FM999999990.00') || ')' INTO v_label
    FROM public.payments WHERE id = v_val::uuid LIMIT 1;
    IF v_label IS NOT NULL THEN
      v_result := (v_result - 'source_payment_id') || jsonb_build_object('pago_origen', v_label);
    END IF;
  END IF;

  IF v_result ? 'catalog_item_id' AND (v_result->>'catalog_item_id') ~ '^[0-9a-fA-F\-]{36}$' THEN
    v_val := v_result->>'catalog_item_id';
    SELECT code || ' (' || name || ')' INTO v_label
    FROM public.tax_catalog WHERE id = v_val::uuid LIMIT 1;
    IF v_label IS NOT NULL THEN
      v_result := (v_result - 'catalog_item_id') || jsonb_build_object('concepto_catalogo', v_label);
    END IF;
  END IF;

  IF v_result ? 'reviewed_by' AND (v_result->>'reviewed_by') ~ '^[0-9a-fA-F\-]{36}$' THEN
    v_val := v_result->>'reviewed_by';
    SELECT full_name || ' (' || doc_type || '-' || doc_number || ')' INTO v_label
    FROM public.taxpayers WHERE id = v_val::uuid LIMIT 1;
    IF v_label IS NOT NULL THEN
      v_result := (v_result - 'reviewed_by') || jsonb_build_object('revisado_por', v_label);
    END IF;
  END IF;

  IF v_result ? 'created_by' AND (v_result->>'created_by') ~ '^[0-9a-fA-F\-]{36}$' THEN
    v_val := v_result->>'created_by';
    SELECT full_name || ' (' || doc_type || '-' || doc_number || ')' INTO v_label
    FROM public.taxpayers WHERE id = v_val::uuid LIMIT 1;
    IF v_label IS NOT NULL THEN
      v_result := (v_result - 'created_by') || jsonb_build_object('creado_por', v_label);
    END IF;
  END IF;

  IF v_result ? 'updated_by' AND (v_result->>'updated_by') ~ '^[0-9a-fA-F\-]{36}$' THEN
    v_val := v_result->>'updated_by';
    SELECT full_name || ' (' || doc_type || '-' || doc_number || ')' INTO v_label
    FROM public.taxpayers WHERE id = v_val::uuid LIMIT 1;
    IF v_label IS NOT NULL THEN
      v_result := (v_result - 'updated_by') || jsonb_build_object('actualizado_por', v_label);
    END IF;
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_audit_json(jsonb) FROM PUBLIC, anon, authenticated;

-- Ocultar insitu_claim_code_hash y expo_push_token en get_taxpayers_paginated
CREATE OR REPLACE FUNCTION public.get_taxpayers_paginated(
  p_role text DEFAULT 'all',
  p_status text DEFAULT 'all',
  p_municipio text DEFAULT 'all',
  p_search text DEFAULT '',
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 15
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_offset integer := GREATEST(0, (COALESCE(p_page, 1) - 1) * LEAST(50, GREATEST(1, COALESCE(p_page_size, 15))));
  v_limit integer := LEAST(50, GREATEST(1, COALESCE(p_page_size, 15)));
  v_search text := lower(trim(COALESCE(p_search, '')));
  v_total bigint;
  v_items jsonb;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acceso denegado.';
  END IF;

  SELECT COUNT(*) INTO v_total
  FROM public.taxpayers t
  WHERE (COALESCE(p_role, 'all') = 'all' OR (p_role = 'collectors' AND t.role IN ('fiscal', 'cobrador')) OR t.role = p_role)
    AND (COALESCE(p_status, 'all') = 'all' OR t.tax_status = p_status)
    AND (COALESCE(p_municipio, 'all') = 'all' OR t.municipio = p_municipio)
    AND (
      v_search = ''
      OR lower(t.full_name) LIKE '%' || v_search || '%'
      OR lower(COALESCE(t.email, '')) LIKE '%' || v_search || '%'
      OR lower(t.doc_type || '-' || t.doc_number) LIKE '%' || v_search || '%'
      OR t.doc_number LIKE '%' || v_search || '%'
    );

  SELECT COALESCE(jsonb_agg(row_data), '[]'::jsonb) INTO v_items
  FROM (
    SELECT (to_jsonb(t) - 'insitu_claim_code_hash' - 'expo_push_token') || jsonb_build_object(
      'has_auth_account', (t.auth_user_id IS NOT NULL),
      'pending_obligations_amount', COALESCE((
        SELECT SUM(GREATEST(0, o.amount - o.paid_amount))
        FROM public.obligations o
        WHERE o.taxpayer_id = t.id AND o.status IN ('pending', 'partial', 'expired')
      ), 0),
      'pending_payments_count', COALESCE((
        SELECT COUNT(*) FROM public.payments p
        WHERE p.taxpayer_id = t.id AND p.status = 'pending'
      ), 0)
    ) AS row_data
    FROM public.taxpayers t
    WHERE (COALESCE(p_role, 'all') = 'all' OR (p_role = 'collectors' AND t.role IN ('fiscal', 'cobrador')) OR t.role = p_role)
      AND (COALESCE(p_status, 'all') = 'all' OR t.tax_status = p_status)
      AND (COALESCE(p_municipio, 'all') = 'all' OR t.municipio = p_municipio)
      AND (
        v_search = ''
        OR lower(t.full_name) LIKE '%' || v_search || '%'
        OR lower(COALESCE(t.email, '')) LIKE '%' || v_search || '%'
        OR lower(t.doc_type || '-' || t.doc_number) LIKE '%' || v_search || '%'
        OR t.doc_number LIKE '%' || v_search || '%'
      )
    ORDER BY t.created_at DESC
    LIMIT v_limit OFFSET v_offset
  ) sub;

  RETURN jsonb_build_object('total', v_total, 'page', GREATEST(1, p_page), 'page_size', v_limit, 'items', v_items);
END;
$$;

-- -----------------------------------------------------------------------------
-- 11. NOTA POST-DESPLIEGUE DE EDGE FUNCTIONS (ALTO-02)
-- -----------------------------------------------------------------------------
-- Una vez desplegada la Edge Function `supabase/functions/auth-login-identifier`
-- en tu proyecto Supabase (`supabase functions deploy auth-login-identifier`),
-- ejecuta la siguiente sentencia para eliminar completamente la enumeración
-- anónima de correos electrónicos por cédula/RIF:
--
--   REVOKE ALL ON FUNCTION public.get_email_by_identifier(text) FROM PUBLIC, anon, authenticated;
--   GRANT EXECUTE ON FUNCTION public.get_email_by_identifier(text) TO service_role;
--
