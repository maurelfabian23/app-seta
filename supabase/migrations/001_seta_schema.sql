-- =============================================================================
-- SETA Aragua (app-seta) - Esquema Inicial Completo, RLS, Triggers y RPCs
-- Migración: 001_seta_schema.sql
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. TABLAS PRINCIPALES E ÍNDICES
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.taxpayers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  email text UNIQUE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 3),
  razon_social text,
  person_type text NOT NULL DEFAULT 'natural' CHECK (person_type IN ('natural', 'juridico')),
  doc_type text NOT NULL CHECK (doc_type IN ('V', 'E', 'P', 'J', 'G', 'C')),
  doc_number text NOT NULL CHECK (doc_number ~ '^\d{6,10}$'),
  phone_area_code text NOT NULL DEFAULT '0412' CHECK (phone_area_code ~ '^\d{4}$'),
  phone_number text NOT NULL DEFAULT '0000000' CHECK (phone_number ~ '^\d{7,15}$'),
  role text NOT NULL DEFAULT 'contribuyente' CHECK (role IN ('contribuyente', 'fiscal', 'cobrador', 'admin')),
  tax_status text NOT NULL DEFAULT 'deudor' CHECK (tax_status IN ('solvente', 'deudor', 'en_revision', 'sancionado', 'inactivo')),
  is_active boolean NOT NULL DEFAULT true,
  is_verified boolean NOT NULL DEFAULT false,
  ritea_completed boolean NOT NULL DEFAULT false,
  estado text NOT NULL DEFAULT 'Aragua',
  municipio text NOT NULL DEFAULT 'Girardot (Maracay)',
  parroquia text,
  direccion_fiscal text NOT NULL DEFAULT 'Maracay, Estado Aragua' CHECK (char_length(trim(direccion_fiscal)) >= 10),
  representante_legal text,
  cedula_representante text,
  rif_document_url text,
  badge_number text,
  credit_balance numeric(14,2) NOT NULL DEFAULT 0 CHECK (credit_balance >= 0),
  assigned_debt numeric(14,2) NOT NULL DEFAULT 0 CHECK (assigned_debt >= 0),
  debt_description text,
  expo_push_token text,
  terms_accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (doc_type, doc_number)
);

CREATE INDEX IF NOT EXISTS idx_taxpayers_auth_user_id ON public.taxpayers (auth_user_id);
CREATE INDEX IF NOT EXISTS idx_taxpayers_role ON public.taxpayers (role);
CREATE INDEX IF NOT EXISTS idx_taxpayers_tax_status ON public.taxpayers (tax_status);
CREATE INDEX IF NOT EXISTS idx_taxpayers_municipio ON public.taxpayers (municipio);
CREATE INDEX IF NOT EXISTS idx_taxpayers_is_active ON public.taxpayers (is_active);
CREATE INDEX IF NOT EXISTS idx_taxpayers_doc_number ON public.taxpayers (doc_number);

CREATE TABLE IF NOT EXISTS public.tax_settings (
  id text PRIMARY KEY,
  bcv_rate numeric(14,4) NOT NULL DEFAULT 45.5000 CHECK (bcv_rate > 0),
  currency_name text NOT NULL DEFAULT 'TCMMV / BCV',
  late_fee_percent numeric(6,4) NOT NULL DEFAULT 0.0500 CHECK (late_fee_percent >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.taxpayers(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_tax_settings_updated_by ON public.tax_settings (updated_by);

CREATE TABLE IF NOT EXISTS public.tax_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9\-_]{3,24}$'),
  name text NOT NULL CHECK (char_length(trim(name)) >= 3),
  category text NOT NULL CHECK (category IN ('tfr', 'papel_sellado', 'mineria', 'contratos', 'deber_formal', 'multa')),
  calculation_type text NOT NULL CHECK (calculation_type IN ('fixed', 'percentage', 'formula')),
  rate_value numeric(14,4) NOT NULL DEFAULT 0 CHECK (rate_value >= 0),
  unit_name text NOT NULL DEFAULT 'TCMMV',
  formula_expression text,
  formula_variables jsonb NOT NULL DEFAULT '[]'::jsonb,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tax_catalog_category ON public.tax_catalog (category);
CREATE INDEX IF NOT EXISTS idx_tax_catalog_is_active ON public.tax_catalog (is_active);

CREATE TABLE IF NOT EXISTS public.tax_catalog_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  catalog_id uuid NOT NULL REFERENCES public.tax_catalog(id) ON DELETE CASCADE,
  changed_by uuid REFERENCES public.taxpayers(id) ON DELETE SET NULL,
  changed_by_name text,
  changed_by_doc text,
  old_values jsonb NOT NULL,
  new_values jsonb NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tax_catalog_history_catalog ON public.tax_catalog_history (catalog_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_tax_catalog_history_changed_by ON public.tax_catalog_history (changed_by);

CREATE TABLE IF NOT EXISTS public.obligations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  planilla_code text UNIQUE NOT NULL DEFAULT ('PLA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  taxpayer_id uuid NOT NULL REFERENCES public.taxpayers(id) ON DELETE CASCADE,
  catalog_item_id uuid REFERENCES public.tax_catalog(id) ON DELETE SET NULL,
  tax_type text NOT NULL,
  category text NOT NULL DEFAULT 'tfr',
  concept text NOT NULL CHECK (char_length(trim(concept)) >= 5),
  period text,
  reference_code text,
  base_amount numeric(14,2) NOT NULL CHECK (base_amount > 0),
  late_fee_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (late_fee_amount >= 0),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  paid_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'partial', 'paid', 'expired', 'rejected')),
  issued_at date NOT NULL DEFAULT CURRENT_DATE,
  due_date date NOT NULL DEFAULT (CURRENT_DATE + 15),
  created_by uuid REFERENCES public.taxpayers(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_obligations_due_after_issued CHECK (due_date >= issued_at)
);

CREATE INDEX IF NOT EXISTS idx_obligations_taxpayer_created ON public.obligations (taxpayer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_obligations_catalog_item ON public.obligations (catalog_item_id);
CREATE INDEX IF NOT EXISTS idx_obligations_created_by ON public.obligations (created_by);
CREATE INDEX IF NOT EXISTS idx_obligations_status ON public.obligations (status);
CREATE INDEX IF NOT EXISTS idx_obligations_category ON public.obligations (category);
CREATE INDEX IF NOT EXISTS idx_obligations_due_date ON public.obligations (due_date);

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES public.obligations(id) ON DELETE CASCADE,
  taxpayer_id uuid NOT NULL REFERENCES public.taxpayers(id) ON DELETE CASCADE,
  payment_method text NOT NULL CHECK (payment_method IN ('pago_movil', 'transferencia', 'efectivo', 'pos', 'credito_fiscal')),
  bank_code text,
  reference_number text NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  credit_generated numeric(14,2) NOT NULL DEFAULT 0 CHECK (credit_generated >= 0),
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  receipt_url text,
  receipt_serial text UNIQUE,
  offline_reference text UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason text,
  reviewed_by uuid REFERENCES public.taxpayers(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_obligation_id ON public.payments (obligation_id);
CREATE INDEX IF NOT EXISTS idx_payments_taxpayer_created ON public.payments (taxpayer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_status_created ON public.payments (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_reference ON public.payments (reference_number);
CREATE INDEX IF NOT EXISTS idx_payments_reviewed_by ON public.payments (reviewed_by);

CREATE TABLE IF NOT EXISTS public.taxpayer_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  taxpayer_id uuid NOT NULL REFERENCES public.taxpayers(id) ON DELETE CASCADE,
  source_payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  applied_obligation_id uuid REFERENCES public.obligations(id) ON DELETE SET NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  movement_type text NOT NULL CHECK (movement_type IN ('credit', 'debit')),
  notes text,
  created_by uuid REFERENCES public.taxpayers(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_credits_taxpayer_created ON public.taxpayer_credits (taxpayer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_credits_source_payment ON public.taxpayer_credits (source_payment_id);
CREATE INDEX IF NOT EXISTS idx_credits_applied_obligation ON public.taxpayer_credits (applied_obligation_id);
CREATE INDEX IF NOT EXISTS idx_credits_created_by ON public.taxpayer_credits (created_by);

CREATE TABLE IF NOT EXISTS public.inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inspector_id uuid NOT NULL REFERENCES public.taxpayers(id) ON DELETE CASCADE,
  taxpayer_id uuid NOT NULL REFERENCES public.taxpayers(id) ON DELETE CASCADE,
  result_status text NOT NULL CHECK (result_status IN ('aprobada', 'infraccion', 'observacion')),
  notes text NOT NULL,
  fine_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (fine_amount >= 0),
  obligation_id uuid REFERENCES public.obligations(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inspections_inspector ON public.inspections (inspector_id);
CREATE INDEX IF NOT EXISTS idx_inspections_taxpayer ON public.inspections (taxpayer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inspections_obligation ON public.inspections (obligation_id);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.taxpayers(id) ON DELETE SET NULL,
  actor_name text,
  actor_doc text,
  table_name text NOT NULL,
  record_id uuid,
  action text NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE')),
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_table_created ON public.audit_logs (table_name, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id ON public.audit_logs (actor_id);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.taxpayers(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  type text NOT NULL DEFAULT 'general' CHECK (type IN ('payment_status', 'kyc_status', 'tax_due', 'obligation_created', 'credit_applied', 'general')),
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '90 days'),
  target_route text,
  target_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications (user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_expires_at ON public.notifications (expires_at);

-- -----------------------------------------------------------------------------
-- 2. FUNCIONES AUXILIARES DE SEGURIDAD (SECURITY DEFINER + search_path fijo)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_my_taxpayer_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT id FROM public.taxpayers WHERE auth_user_id = (select auth.uid()) LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT role FROM public.taxpayers WHERE auth_user_id = (select auth.uid()) AND is_active = true LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_my_account_active()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (SELECT is_active FROM public.taxpayers WHERE auth_user_id = (select auth.uid()) LIMIT 1),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (SELECT role IN ('admin', 'fiscal', 'cobrador') AND is_active = true
     FROM public.taxpayers WHERE auth_user_id = (select auth.uid()) LIMIT 1),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (SELECT role = 'admin' AND is_active = true
     FROM public.taxpayers WHERE auth_user_id = (select auth.uid()) LIMIT 1),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.recalculate_taxpayer_status(p_taxpayer_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_current_status text;
  v_assigned_debt numeric(14,2);
  v_unpaid_obligations numeric(14,2);
BEGIN
  SELECT tax_status, COALESCE(assigned_debt, 0)
    INTO v_current_status, v_assigned_debt
  FROM public.taxpayers
  WHERE id = p_taxpayer_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Preservar estatus administrativos explícitos (inactivo o sancionado)
  IF v_current_status IN ('inactivo', 'sancionado') THEN
    RETURN;
  END IF;

  SELECT COALESCE(SUM(GREATEST(0, amount - paid_amount)), 0)
    INTO v_unpaid_obligations
  FROM public.obligations
  WHERE taxpayer_id = p_taxpayer_id
    AND status IN ('pending', 'partial', 'expired');

  UPDATE public.taxpayers
  SET tax_status = CASE
        WHEN (v_unpaid_obligations + v_assigned_debt) > 0 THEN 'deudor'
        ELSE 'solvente'
      END,
      updated_at = now()
  WHERE id = p_taxpayer_id;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. TRIGGERS (VINCULACIÓN AUTH, HISTORIAL DE CONCEPTOS, AUDITORÍA)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_taxpayers_updated_at ON public.taxpayers;
CREATE TRIGGER trg_taxpayers_updated_at BEFORE UPDATE ON public.taxpayers
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_tax_catalog_updated_at ON public.tax_catalog;
CREATE TRIGGER trg_tax_catalog_updated_at BEFORE UPDATE ON public.tax_catalog
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_obligations_updated_at ON public.obligations;
CREATE TRIGGER trg_obligations_updated_at BEFORE UPDATE ON public.obligations
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Trigger para registrar contribuyente o vincular perfil in-situ al crear auth.users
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
  v_person_type text;
  v_existing_id uuid;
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

  -- Si existe un perfil in-situ con el mismo documento y sin auth_user_id, vincularlo
  SELECT id INTO v_existing_id
  FROM public.taxpayers
  WHERE doc_type = v_doc_type
    AND doc_number = v_doc_number
    AND auth_user_id IS NULL
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.taxpayers
    SET auth_user_id = NEW.id,
        email = lower(NEW.email),
        terms_accepted_at = now(),
        updated_at = now()
    WHERE id = v_existing_id;
    RETURN NEW;
  END IF;

  -- Siempre asignar rol 'contribuyente' en registro público (nunca confiar en metadata para elevar privilegios)
  INSERT INTO public.taxpayers (
    auth_user_id,
    email,
    full_name,
    razon_social,
    person_type,
    doc_type,
    doc_number,
    phone_area_code,
    phone_number,
    role,
    tax_status,
    is_active,
    is_verified,
    ritea_completed,
    municipio,
    direccion_fiscal,
    terms_accepted_at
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

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Trigger para historial de modificaciones en tax_catalog
CREATE OR REPLACE FUNCTION public.log_tax_catalog_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor record;
BEGIN
  SELECT id, full_name, (doc_type || '-' || doc_number) AS doc
    INTO v_actor
  FROM public.taxpayers
  WHERE auth_user_id = (select auth.uid())
  LIMIT 1;

  INSERT INTO public.tax_catalog_history (
    catalog_id,
    changed_by,
    changed_by_name,
    changed_by_doc,
    old_values,
    new_values
  ) VALUES (
    NEW.id,
    v_actor.id,
    COALESCE(v_actor.full_name, 'Sistema'),
    COALESCE(v_actor.doc, 'SISTEMA'),
    to_jsonb(OLD),
    to_jsonb(NEW)
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tax_catalog_history ON public.tax_catalog;
CREATE TRIGGER trg_tax_catalog_history
AFTER UPDATE ON public.tax_catalog
FOR EACH ROW EXECUTE FUNCTION public.log_tax_catalog_change();

-- Trigger genérico de auditoría con cédula/nombre del actor
CREATE OR REPLACE FUNCTION public.log_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor record;
  v_record_id uuid := NULL;
  v_old jsonb := NULL;
  v_new jsonb := NULL;
BEGIN
  SELECT id, full_name, (doc_type || '-' || doc_number) AS doc
    INTO v_actor
  FROM public.taxpayers
  WHERE auth_user_id = (select auth.uid())
  LIMIT 1;

  IF TG_OP = 'INSERT' THEN
    v_new := to_jsonb(NEW);
    IF v_new ? 'id' AND (v_new->>'id') ~ '^[0-9a-fA-F\-]{36}$' THEN
      v_record_id := (v_new->>'id')::uuid;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    IF v_new ? 'id' AND (v_new->>'id') ~ '^[0-9a-fA-F\-]{36}$' THEN
      v_record_id := (v_new->>'id')::uuid;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    v_old := to_jsonb(OLD);
    IF v_old ? 'id' AND (v_old->>'id') ~ '^[0-9a-fA-F\-]{36}$' THEN
      v_record_id := (v_old->>'id')::uuid;
    END IF;
  END IF;

  INSERT INTO public.audit_logs (
    actor_id,
    actor_name,
    actor_doc,
    table_name,
    record_id,
    action,
    old_data,
    new_data
  ) VALUES (
    v_actor.id,
    COALESCE(v_actor.full_name, 'Sistema SETA'),
    COALESCE(v_actor.doc, 'SISTEMA'),
    TG_TABLE_NAME,
    v_record_id,
    TG_OP,
    v_old,
    v_new
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_taxpayers ON public.taxpayers;
CREATE TRIGGER trg_audit_taxpayers AFTER INSERT OR UPDATE OR DELETE ON public.taxpayers
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

DROP TRIGGER IF EXISTS trg_audit_obligations ON public.obligations;
CREATE TRIGGER trg_audit_obligations AFTER INSERT OR UPDATE OR DELETE ON public.obligations
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

DROP TRIGGER IF EXISTS trg_audit_payments ON public.payments;
CREATE TRIGGER trg_audit_payments AFTER INSERT OR UPDATE OR DELETE ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

DROP TRIGGER IF EXISTS trg_audit_tax_catalog ON public.tax_catalog;
CREATE TRIGGER trg_audit_tax_catalog AFTER INSERT OR UPDATE OR DELETE ON public.tax_catalog
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

DROP TRIGGER IF EXISTS trg_audit_tax_settings ON public.tax_settings;
CREATE TRIGGER trg_audit_tax_settings AFTER INSERT OR UPDATE OR DELETE ON public.tax_settings
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

DROP TRIGGER IF EXISTS trg_audit_taxpayer_credits ON public.taxpayer_credits;
CREATE TRIGGER trg_audit_taxpayer_credits AFTER INSERT OR UPDATE OR DELETE ON public.taxpayer_credits
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

-- -----------------------------------------------------------------------------
-- 4. POLÍTICAS RLS (ESTRICTAS, TO authenticated, (select auth.uid()))
-- -----------------------------------------------------------------------------

ALTER TABLE public.taxpayers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_catalog_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.obligations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.taxpayer_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- taxpayers
DROP POLICY IF EXISTS "taxpayers_select_own_or_staff" ON public.taxpayers;
CREATE POLICY "taxpayers_select_own_or_staff" ON public.taxpayers
  FOR SELECT TO authenticated
  USING (auth_user_id = (select auth.uid()) OR public.is_staff());

DROP POLICY IF EXISTS "taxpayers_update_own_safe" ON public.taxpayers;
CREATE POLICY "taxpayers_update_own_safe" ON public.taxpayers
  FOR UPDATE TO authenticated
  USING (auth_user_id = (select auth.uid()))
  WITH CHECK (auth_user_id = (select auth.uid()));

-- Trigger SECURITY INVOKER para impedir que un contribuyente se auto-eleve privilegios o estatus por UPDATE directo
-- En UPDATE directo vía PostgREST, current_user='authenticated'. Desde RPCs SECURITY DEFINER o SQL editor, current_user='postgres'/'supabase_admin'.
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
     OR NEW.assigned_debt IS DISTINCT FROM OLD.assigned_debt THEN
    RAISE EXCEPTION 'No tienes permisos para modificar campos protegidos de tu perfil tributario.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_taxpayer_columns ON public.taxpayers;
CREATE TRIGGER trg_guard_taxpayer_columns
BEFORE UPDATE ON public.taxpayers
FOR EACH ROW EXECUTE FUNCTION public.guard_taxpayer_protected_columns();

DROP POLICY IF EXISTS "taxpayers_admin_manage" ON public.taxpayers;
CREATE POLICY "taxpayers_admin_manage" ON public.taxpayers
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- tax_settings
DROP POLICY IF EXISTS "tax_settings_select_auth" ON public.tax_settings;
CREATE POLICY "tax_settings_select_auth" ON public.tax_settings
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "tax_settings_admin_write" ON public.tax_settings;
CREATE POLICY "tax_settings_admin_write" ON public.tax_settings
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- tax_catalog
DROP POLICY IF EXISTS "tax_catalog_select_auth" ON public.tax_catalog;
CREATE POLICY "tax_catalog_select_auth" ON public.tax_catalog
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_staff());

DROP POLICY IF EXISTS "tax_catalog_admin_write" ON public.tax_catalog;
CREATE POLICY "tax_catalog_admin_write" ON public.tax_catalog
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- tax_catalog_history
DROP POLICY IF EXISTS "tax_catalog_history_staff_select" ON public.tax_catalog_history;
CREATE POLICY "tax_catalog_history_staff_select" ON public.tax_catalog_history
  FOR SELECT TO authenticated
  USING (public.is_staff());

-- obligations
DROP POLICY IF EXISTS "obligations_select_own_or_staff" ON public.obligations;
CREATE POLICY "obligations_select_own_or_staff" ON public.obligations
  FOR SELECT TO authenticated
  USING (taxpayer_id = public.get_my_taxpayer_id() OR public.is_staff());

DROP POLICY IF EXISTS "obligations_staff_manage" ON public.obligations;
CREATE POLICY "obligations_staff_manage" ON public.obligations
  FOR ALL TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

-- payments (contribuyentes leen los suyos; inserción/aprobación/rechazo vía RPCs seguras)
DROP POLICY IF EXISTS "payments_select_own_or_staff" ON public.payments;
CREATE POLICY "payments_select_own_or_staff" ON public.payments
  FOR SELECT TO authenticated
  USING (taxpayer_id = public.get_my_taxpayer_id() OR public.is_staff());

DROP POLICY IF EXISTS "payments_admin_manage" ON public.payments;
CREATE POLICY "payments_admin_manage" ON public.payments
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- taxpayer_credits
DROP POLICY IF EXISTS "credits_select_own_or_staff" ON public.taxpayer_credits;
CREATE POLICY "credits_select_own_or_staff" ON public.taxpayer_credits
  FOR SELECT TO authenticated
  USING (taxpayer_id = public.get_my_taxpayer_id() OR public.is_staff());

-- inspections
DROP POLICY IF EXISTS "inspections_staff_select" ON public.inspections;
CREATE POLICY "inspections_staff_select" ON public.inspections
  FOR SELECT TO authenticated
  USING (public.is_staff() OR taxpayer_id = public.get_my_taxpayer_id());

DROP POLICY IF EXISTS "inspections_staff_insert" ON public.inspections;
CREATE POLICY "inspections_staff_insert" ON public.inspections
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff() AND inspector_id = public.get_my_taxpayer_id());

-- audit_logs
DROP POLICY IF EXISTS "audit_logs_admin_select" ON public.audit_logs;
CREATE POLICY "audit_logs_admin_select" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- notifications
DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own" ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = public.get_my_taxpayer_id() OR public.is_admin());

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = public.get_my_taxpayer_id())
  WITH CHECK (user_id = public.get_my_taxpayer_id());

DROP POLICY IF EXISTS "notifications_staff_insert" ON public.notifications;
CREATE POLICY "notifications_staff_insert" ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff());

-- -----------------------------------------------------------------------------
-- 5. STORAGE BUCKETS (MÁX. 5 MB, MIME VALIDADO)
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('payment_receipts', 'payment_receipts', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('kyc_documents', 'kyc_documents', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "receipts_select" ON storage.objects;
CREATE POLICY "receipts_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id IN ('payment_receipts', 'kyc_documents'));

DROP POLICY IF EXISTS "receipts_insert" ON storage.objects;
CREATE POLICY "receipts_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('payment_receipts', 'kyc_documents'));

DROP POLICY IF EXISTS "receipts_update" ON storage.objects;
CREATE POLICY "receipts_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id IN ('payment_receipts', 'kyc_documents'))
  WITH CHECK (bucket_id IN ('payment_receipts', 'kyc_documents'));

-- -----------------------------------------------------------------------------
-- 6. RPCs TRANSACCIONALES Y DE CONSULTA PAGINADA
-- -----------------------------------------------------------------------------

-- 6.1 Verificar disponibilidad antes de registro (previene falsos éxitos)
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
  v_can_link_insitu boolean := false;
BEGIN
  IF v_email <> '' THEN
    SELECT EXISTS (
      SELECT 1 FROM auth.users WHERE lower(email) = v_email
      UNION ALL
      SELECT 1 FROM public.taxpayers WHERE lower(email) = v_email
    ) INTO v_email_taken;
  END IF;

  IF v_doc_number <> '' THEN
    IF EXISTS (
      SELECT 1 FROM public.taxpayers
      WHERE doc_type = v_doc_type AND doc_number = v_doc_number AND auth_user_id IS NOT NULL
    ) THEN
      v_doc_taken := true;
    ELSIF EXISTS (
      SELECT 1 FROM public.taxpayers
      WHERE doc_type = v_doc_type AND doc_number = v_doc_number AND auth_user_id IS NULL
    ) THEN
      v_can_link_insitu := true;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'email_taken', v_email_taken,
    'doc_taken', v_doc_taken,
    'can_link_insitu', v_can_link_insitu,
    'available', (NOT v_email_taken AND NOT v_doc_taken)
  );
END;
$$;

-- 6.2 Resolver correo por RIF o Cédula para Login
CREATE OR REPLACE FUNCTION public.get_email_by_identifier(p_identifier text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_raw text := upper(trim(COALESCE(p_identifier, '')));
  v_doc_number text := regexp_replace(v_raw, '[^0-9]', '', 'g');
  v_doc_type text := NULL;
  v_email text;
BEGIN
  IF v_raw ~ '^[VEPJGC]\-' THEN
    v_doc_type := substr(v_raw, 1, 1);
  END IF;

  IF v_doc_type IS NOT NULL THEN
    SELECT email INTO v_email
    FROM public.taxpayers
    WHERE doc_type = v_doc_type
      AND doc_number = v_doc_number
      AND email IS NOT NULL
      AND is_active = true
    LIMIT 1;
  ELSE
    SELECT email INTO v_email
    FROM public.taxpayers
    WHERE doc_number = v_doc_number
      AND email IS NOT NULL
      AND is_active = true
    LIMIT 1;
  END IF;

  RETURN v_email;
END;
$$;

-- 6.3 Aprobar pago transaccionalmente (con excedente -> crédito tributario y recibo serial)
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
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acceso denegado: solo administradores o recaudadores activos pueden aprobar pagos.';
  END IF;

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
      reviewed_by = COALESCE(v_caller_id, p_admin_id),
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
      taxpayer_id,
      source_payment_id,
      applied_obligation_id,
      amount,
      movement_type,
      notes,
      created_by
    ) VALUES (
      v_payment.taxpayer_id,
      v_payment.id,
      v_obligation.id,
      v_overpayment,
      'credit',
      'Excedente automático del pago Ref. ' || v_payment.reference_number || ' sobre obligación ' || v_obligation.planilla_code,
      v_caller_id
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
         ELSE 'Pago Aprobado — Comprobante Emitido' END,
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

-- 6.4 Rechazar pago transaccionalmente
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
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acceso denegado.';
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

-- 6.5 Registrar pago completo (Online / Offline Sync / In Situ) con límite de saldo real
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
  v_obl_id uuid := p_obligation_id;
  v_obl record;
  v_pending_sum numeric(14,2) := 0;
  v_effective_remaining numeric(14,2);
  v_payment_id uuid;
  v_approval_result jsonb := NULL;
  v_admin record;
  v_taxpayer_name text;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para registrar pagos.';
  END IF;

  IF NOT v_is_staff AND p_taxpayer_id <> v_caller_id THEN
    RAISE EXCEPTION 'No tienes permisos para registrar pagos de otro contribuyente.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'El monto del pago debe ser mayor a 0.';
  END IF;

  IF p_payment_method NOT IN ('pago_movil', 'transferencia', 'efectivo', 'pos', 'credito_fiscal') THEN
    RAISE EXCEPTION 'Método de pago inválido.';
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
    INSERT INTO public.obligations (
      taxpayer_id, catalog_item_id, tax_type, category, concept,
      base_amount, late_fee_amount, amount, paid_amount, status,
      issued_at, due_date, created_by
    ) VALUES (
      p_taxpayer_id,
      p_catalog_item_id,
      COALESCE(NULLIF(trim(p_tax_type), ''), 'tfr'),
      COALESCE(NULLIF(trim(p_category), ''), 'tfr'),
      CASE WHEN char_length(trim(COALESCE(p_concept, ''))) >= 5 THEN trim(p_concept) ELSE 'Autoliquidación Tributaria SETA' END,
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

  IF p_approve_insitu = true AND v_is_staff THEN
    v_approval_result := public.aprobar_pago_transaccional(v_payment_id, v_caller_id);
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

-- 6.6 Aplicar saldo a favor (crédito tributario) a una obligación
CREATE OR REPLACE FUNCTION public.aplicar_credito_a_obligacion(p_obligation_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := public.get_my_taxpayer_id();
  v_obl record;
  v_tp record;
  v_remaining numeric(14,2);
  v_apply numeric(14,2);
  v_new_paid numeric(14,2);
  v_new_status text;
  v_serial text;
  v_payment_id uuid;
BEGIN
  SELECT * INTO v_obl FROM public.obligations WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Obligación no encontrada.'; END IF;

  IF NOT public.is_staff() AND v_obl.taxpayer_id <> v_caller_id THEN
    RAISE EXCEPTION 'No tienes permisos para aplicar saldo a esta obligación.';
  END IF;

  IF v_obl.status = 'paid' THEN
    RAISE EXCEPTION 'Esta obligación ya está pagada.';
  END IF;

  SELECT * INTO v_tp FROM public.taxpayers WHERE id = v_obl.taxpayer_id FOR UPDATE;
  IF v_tp.credit_balance <= 0 THEN
    RAISE EXCEPTION 'No dispones de saldo a favor (crédito tributario) suficiente.';
  END IF;

  v_remaining := GREATEST(0, v_obl.amount - v_obl.paid_amount);
  v_apply := LEAST(v_tp.credit_balance, v_remaining);
  IF v_apply <= 0 THEN
    RAISE EXCEPTION 'No existe saldo pendiente por cubrir.';
  END IF;

  v_new_paid := v_obl.paid_amount + v_apply;
  v_new_status := CASE WHEN v_new_paid >= v_obl.amount THEN 'paid' ELSE 'partial' END;
  v_serial := 'SETA-CRED-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));

  INSERT INTO public.payments (
    obligation_id, taxpayer_id, payment_method, bank_code,
    reference_number, amount, payment_date, receipt_serial,
    status, reviewed_by, reviewed_at
  ) VALUES (
    v_obl.id, v_tp.id, 'credito_fiscal', NULL,
    v_serial, v_apply, CURRENT_DATE, v_serial,
    'approved', v_caller_id, now()
  ) RETURNING id INTO v_payment_id;

  INSERT INTO public.taxpayer_credits (
    taxpayer_id, source_payment_id, applied_obligation_id,
    amount, movement_type, notes, created_by
  ) VALUES (
    v_tp.id, v_payment_id, v_obl.id,
    v_apply, 'debit',
    'Aplicación de saldo a favor a obligación ' || v_obl.planilla_code,
    v_caller_id
  );

  UPDATE public.taxpayers
  SET credit_balance = credit_balance - v_apply,
      updated_at = now()
  WHERE id = v_tp.id;

  UPDATE public.obligations
  SET paid_amount = v_new_paid,
      status = v_new_status,
      updated_at = now()
  WHERE id = v_obl.id;

  PERFORM public.recalculate_taxpayer_status(v_tp.id);

  INSERT INTO public.notifications (user_id, title, body, type, target_route, target_id)
  VALUES (
    v_tp.id,
    'Saldo a Favor Aplicado',
    'Se aplicaron Bs. ' || to_char(v_apply, 'FM999999990.00') || ' de crédito tributario a la obligación ' || v_obl.planilla_code || '. Comprobante: ' || v_serial,
    'credit_applied',
    '/(contribuyente)/comprobantes',
    v_payment_id::text
  );

  RETURN jsonb_build_object(
    'applied_amount', v_apply,
    'receipt_serial', v_serial,
    'obligation_status', v_new_status,
    'remaining_credit', v_tp.credit_balance - v_apply
  );
END;
$$;

-- 6.7 Sincronizar obligaciones vencidas y notificar
CREATE OR REPLACE FUNCTION public.sync_expired_obligations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row record;
  v_count integer := 0;
BEGIN
  FOR v_row IN
    UPDATE public.obligations
    SET status = 'expired', updated_at = now()
    WHERE status IN ('pending', 'partial')
      AND due_date < CURRENT_DATE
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

-- 6.8 Aplicar recargo/mora o prórroga a una obligación vencida
CREATE OR REPLACE FUNCTION public.apply_late_fee_to_obligation(
  p_obligation_id uuid,
  p_late_fee numeric,
  p_new_due_date date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_obl record;
  v_new_fee numeric(14,2);
  v_new_total numeric(14,2);
  v_new_status text;
  v_due date;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acceso denegado.';
  END IF;
  IF COALESCE(p_late_fee, 0) < 0 THEN
    RAISE EXCEPTION 'El recargo no puede ser negativo.';
  END IF;

  SELECT * INTO v_obl FROM public.obligations WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Obligación no encontrada.'; END IF;

  v_new_fee := COALESCE(v_obl.late_fee_amount, 0) + COALESCE(p_late_fee, 0);
  v_new_total := v_obl.base_amount + v_new_fee;
  v_due := COALESCE(p_new_due_date, GREATEST(v_obl.due_date, CURRENT_DATE + 15));
  IF v_due < v_obl.issued_at THEN
    v_due := CURRENT_DATE + 15;
  END IF;

  v_new_status := CASE
    WHEN v_obl.paid_amount >= v_new_total THEN 'paid'
    WHEN v_obl.paid_amount > 0 THEN 'partial'
    ELSE 'pending'
  END;

  UPDATE public.obligations
  SET late_fee_amount = v_new_fee,
      amount = v_new_total,
      due_date = v_due,
      status = v_new_status,
      updated_at = now()
  WHERE id = p_obligation_id;

  PERFORM public.recalculate_taxpayer_status(v_obl.taxpayer_id);

  INSERT INTO public.notifications (user_id, title, body, type, target_route, target_id)
  VALUES (
    v_obl.taxpayer_id,
    'Recargo / Prórroga Aplicada',
    'Obligación ' || v_obl.planilla_code || ': nuevo total Bs. ' || to_char(v_new_total, 'FM999999990.00') || '. Nueva fecha límite: ' || to_char(v_due, 'DD/MM/YYYY') || '.',
    'tax_due',
    '/(contribuyente)/mis-obligaciones',
    v_obl.id::text
  );

  RETURN jsonb_build_object(
    'obligation_id', p_obligation_id,
    'late_fee_amount', v_new_fee,
    'amount', v_new_total,
    'due_date', v_due,
    'status', v_new_status
  );
END;
$$;

-- 6.9 Registrar contribuyente in-situ (sin auth ni correo/contraseña)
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

  INSERT INTO public.taxpayers (
    auth_user_id, email, full_name, razon_social, person_type,
    doc_type, doc_number, phone_area_code, phone_number,
    role, tax_status, is_active, is_verified, ritea_completed,
    municipio, parroquia, direccion_fiscal,
    representante_legal, cedula_representante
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
    NULLIF(regexp_replace(COALESCE(p_cedula_representante, ''), '[^0-9]', '', 'g'), '')
  ) RETURNING id INTO v_new_id;

  RETURN jsonb_build_object(
    'id', v_new_id,
    'doc', v_doc_type || '-' || v_doc_number,
    'full_name', trim(p_full_name)
  );
END;
$$;

-- 6.10 Crear obligación desde Admin/Recaudador (con pago in-situ opcional)
CREATE OR REPLACE FUNCTION public.create_obligation_admin(
  p_taxpayer_id uuid,
  p_catalog_item_id uuid,
  p_category text,
  p_concept text,
  p_amount numeric,
  p_issued_at date,
  p_due_date date,
  p_register_payment_now boolean DEFAULT false,
  p_period text DEFAULT NULL,
  p_reference_code text DEFAULT NULL,
  p_payment_method text DEFAULT 'efectivo',
  p_bank_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := public.get_my_taxpayer_id();
  v_obl_id uuid;
  v_planilla text;
  v_payment_res jsonb := NULL;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acceso denegado.';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'El monto debe ser mayor a 0.';
  END IF;
  IF p_due_date < p_issued_at THEN
    RAISE EXCEPTION 'La fecha de vencimiento no puede ser anterior a la fecha de emisión.';
  END IF;

  INSERT INTO public.obligations (
    taxpayer_id, catalog_item_id, tax_type, category, concept,
    period, reference_code, base_amount, late_fee_amount, amount,
    paid_amount, status, issued_at, due_date, created_by
  ) VALUES (
    p_taxpayer_id,
    p_catalog_item_id,
    COALESCE(NULLIF(trim(p_category), ''), 'tfr'),
    COALESCE(NULLIF(trim(p_category), ''), 'tfr'),
    trim(p_concept),
    CASE WHEN p_register_payment_now THEN NULLIF(trim(COALESCE(p_period, '')), '') ELSE NULL END,
    CASE WHEN p_register_payment_now THEN NULLIF(trim(COALESCE(p_reference_code, '')), '') ELSE NULL END,
    p_amount,
    0,
    p_amount,
    0,
    'pending',
    p_issued_at,
    p_due_date,
    v_caller_id
  ) RETURNING id, planilla_code INTO v_obl_id, v_planilla;

  PERFORM public.recalculate_taxpayer_status(p_taxpayer_id);

  IF p_register_payment_now THEN
    v_payment_res := public.registrar_pago_completo(
      p_taxpayer_id => p_taxpayer_id,
      p_obligation_id => v_obl_id,
      p_catalog_item_id => p_catalog_item_id,
      p_tax_type => p_category,
      p_category => p_category,
      p_concept => p_concept,
      p_amount => p_amount,
      p_payment_method => COALESCE(NULLIF(p_payment_method, ''), 'efectivo'),
      p_bank_code => NULLIF(trim(COALESCE(p_bank_code, '')), ''),
      p_reference_number => COALESCE(NULLIF(trim(COALESCE(p_reference_code, '')), ''), 'INSITU-' || v_planilla),
      p_payment_date => CURRENT_DATE,
      p_receipt_url => NULL,
      p_offline_reference => NULL,
      p_approve_insitu => true
    );
  ELSE
    INSERT INTO public.notifications (user_id, title, body, type, target_route, target_id)
    VALUES (
      p_taxpayer_id,
      'Nueva Obligación Tributaria Asignada',
      'Se emitió la planilla ' || v_planilla || ' (' || trim(p_concept) || ') por Bs. ' || to_char(p_amount, 'FM999999990.00') || '. Vence: ' || to_char(p_due_date, 'DD/MM/YYYY') || '.',
      'obligation_created',
      '/(contribuyente)/mis-obligaciones',
      v_obl_id::text
    );
  END IF;

  RETURN jsonb_build_object(
    'obligation_id', v_obl_id,
    'planilla_code', v_planilla,
    'payment', v_payment_res
  );
END;
$$;

-- 6.11 Verificar QR del contribuyente en sitio (Fiscal / Admin)
CREATE OR REPLACE FUNCTION public.verify_taxpayer_qr(p_identifier text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tp record;
  v_unpaid_count int := 0;
  v_unpaid_total numeric(14,2) := 0;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acceso denegado: solo personal autorizado puede verificar QR.';
  END IF;

  IF p_identifier ~ '^[0-9a-fA-F\-]{36}$' THEN
    SELECT * INTO v_tp FROM public.taxpayers
    WHERE id = p_identifier::uuid OR auth_user_id = p_identifier::uuid
    LIMIT 1;
  ELSE
    SELECT * INTO v_tp FROM public.taxpayers
    WHERE doc_number = regexp_replace(COALESCE(p_identifier, ''), '[^0-9]', '', 'g')
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COUNT(*), COALESCE(SUM(GREATEST(0, amount - paid_amount)), 0)
    INTO v_unpaid_count, v_unpaid_total
  FROM public.obligations
  WHERE taxpayer_id = v_tp.id AND status IN ('pending', 'partial', 'expired');

  RETURN to_jsonb(v_tp) || jsonb_build_object(
    'unpaid_obligations_count', v_unpaid_count,
    'unpaid_obligations_total', v_unpaid_total
  );
END;
$$;

-- 6.12 Activar / Desactivar Recaudador o Fiscal
CREATE OR REPLACE FUNCTION public.toggle_collector_status(
  p_user_id uuid,
  p_is_active boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: solo el administrador puede gestionar recaudadores.';
  END IF;

  UPDATE public.taxpayers
  SET is_active = p_is_active,
      tax_status = CASE WHEN p_is_active THEN 'solvente' ELSE 'inactivo' END,
      updated_at = now()
  WHERE id = p_user_id
    AND role IN ('fiscal', 'cobrador');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Recaudador o fiscal no encontrado.';
  END IF;

  RETURN jsonb_build_object('id', p_user_id, 'is_active', p_is_active);
END;
$$;

-- 6.13 Listado paginado de contribuyentes / usuarios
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
    SELECT to_jsonb(t) || jsonb_build_object(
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

-- 6.14 Resumen tributario por contribuyente (semanal / mensual / total)
CREATE OR REPLACE FUNCTION public.get_taxpayer_summary(
  p_taxpayer_id uuid,
  p_period text DEFAULT 'all'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_start timestamptz := NULL;
  v_paid_count bigint := 0;
  v_paid_total numeric(14,2) := 0;
  v_pending_total numeric(14,2) := 0;
  v_credit_balance numeric(14,2) := 0;
  v_breakdown jsonb;
BEGIN
  IF NOT public.is_staff() AND p_taxpayer_id <> public.get_my_taxpayer_id() THEN
    RAISE EXCEPTION 'Acceso denegado.';
  END IF;

  IF p_period = 'weekly' THEN
    v_start := now() - interval '7 days';
  ELSIF p_period = 'monthly' THEN
    v_start := now() - interval '30 days';
  END IF;

  SELECT COUNT(*), COALESCE(SUM(p.amount), 0)
    INTO v_paid_count, v_paid_total
  FROM public.payments p
  WHERE p.taxpayer_id = p_taxpayer_id
    AND p.status = 'approved'
    AND (v_start IS NULL OR p.reviewed_at >= v_start OR p.created_at >= v_start);

  SELECT COALESCE(SUM(GREATEST(0, o.amount - o.paid_amount)), 0)
    INTO v_pending_total
  FROM public.obligations o
  WHERE o.taxpayer_id = p_taxpayer_id
    AND o.status IN ('pending', 'partial', 'expired')
    AND (v_start IS NULL OR o.created_at >= v_start);

  SELECT COALESCE(credit_balance, 0) INTO v_credit_balance
  FROM public.taxpayers WHERE id = p_taxpayer_id;

  SELECT COALESCE(jsonb_agg(b), '[]'::jsonb) INTO v_breakdown
  FROM (
    SELECT jsonb_build_object(
      'category', o.category,
      'count', COUNT(*),
      'total_amount', COALESCE(SUM(o.amount), 0),
      'paid_amount', COALESCE(SUM(o.paid_amount), 0),
      'pending_amount', COALESCE(SUM(GREATEST(0, o.amount - o.paid_amount)), 0)
    ) AS b
    FROM public.obligations o
    WHERE o.taxpayer_id = p_taxpayer_id
      AND (v_start IS NULL OR o.created_at >= v_start)
    GROUP BY o.category
    ORDER BY SUM(o.amount) DESC
  ) sub;

  RETURN jsonb_build_object(
    'period', p_period,
    'paid_count', v_paid_count,
    'paid_total', v_paid_total,
    'pending_total', v_pending_total,
    'credit_balance', v_credit_balance,
    'breakdown_by_category', v_breakdown
  );
END;
$$;

-- 6.15 Listado paginado de obligaciones (sincroniza vencidas antes de consultar)
CREATE OR REPLACE FUNCTION public.get_obligations_paginated(
  p_taxpayer_id uuid DEFAULT NULL,
  p_status text DEFAULT 'all',
  p_category text DEFAULT 'all',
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
  v_caller_id uuid := public.get_my_taxpayer_id();
  v_is_staff boolean := public.is_staff();
  v_target_tp uuid := CASE WHEN v_is_staff THEN p_taxpayer_id ELSE v_caller_id END;
  v_offset integer := GREATEST(0, (COALESCE(p_page, 1) - 1) * LEAST(50, GREATEST(1, COALESCE(p_page_size, 15))));
  v_limit integer := LEAST(50, GREATEST(1, COALESCE(p_page_size, 15)));
  v_search text := lower(trim(COALESCE(p_search, '')));
  v_total bigint;
  v_items jsonb;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión.';
  END IF;

  PERFORM public.sync_expired_obligations();

  SELECT COUNT(*) INTO v_total
  FROM public.obligations o
  JOIN public.taxpayers t ON t.id = o.taxpayer_id
  WHERE (v_target_tp IS NULL OR o.taxpayer_id = v_target_tp)
    AND (COALESCE(p_status, 'all') = 'all' OR o.status = p_status)
    AND (COALESCE(p_category, 'all') = 'all' OR o.category = p_category)
    AND (
      v_search = ''
      OR lower(o.concept) LIKE '%' || v_search || '%'
      OR lower(o.planilla_code) LIKE '%' || v_search || '%'
      OR lower(t.full_name) LIKE '%' || v_search || '%'
      OR (t.doc_number LIKE '%' || v_search || '%')
    );

  SELECT COALESCE(jsonb_agg(row_data), '[]'::jsonb) INTO v_items
  FROM (
    SELECT to_jsonb(o) || jsonb_build_object(
      'taxpayer_name', t.full_name,
      'taxpayer_doc', t.doc_type || '-' || t.doc_number,
      'taxpayer_municipio', t.municipio,
      'pending_payments_amount', COALESCE((
        SELECT SUM(p.amount) FROM public.payments p
        WHERE p.obligation_id = o.id AND p.status = 'pending'
      ), 0),
      'remaining_amount', GREATEST(0, o.amount - o.paid_amount),
      'effective_remaining', GREATEST(0, o.amount - o.paid_amount - COALESCE((
        SELECT SUM(p.amount) FROM public.payments p
        WHERE p.obligation_id = o.id AND p.status = 'pending'
      ), 0))
    ) AS row_data
    FROM public.obligations o
    JOIN public.taxpayers t ON t.id = o.taxpayer_id
    WHERE (v_target_tp IS NULL OR o.taxpayer_id = v_target_tp)
      AND (COALESCE(p_status, 'all') = 'all' OR o.status = p_status)
      AND (COALESCE(p_category, 'all') = 'all' OR o.category = p_category)
      AND (
        v_search = ''
        OR lower(o.concept) LIKE '%' || v_search || '%'
        OR lower(o.planilla_code) LIKE '%' || v_search || '%'
        OR lower(t.full_name) LIKE '%' || v_search || '%'
        OR (t.doc_number LIKE '%' || v_search || '%')
      )
    ORDER BY o.issued_at DESC, o.due_date ASC, o.created_at DESC
    LIMIT v_limit OFFSET v_offset
  ) sub;

  RETURN jsonb_build_object('total', v_total, 'page', GREATEST(1, p_page), 'page_size', v_limit, 'items', v_items);
END;
$$;

-- 6.16 Pagos agrupados por contribuyente y obligación (paginado por RPC)
CREATE OR REPLACE FUNCTION public.get_payments_grouped_paginated(
  p_status text DEFAULT 'pending',
  p_search text DEFAULT '',
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 12
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_offset integer := GREATEST(0, (COALESCE(p_page, 1) - 1) * LEAST(50, GREATEST(1, COALESCE(p_page_size, 12))));
  v_limit integer := LEAST(50, GREATEST(1, COALESCE(p_page_size, 12)));
  v_search text := lower(trim(COALESCE(p_search, '')));
  v_total bigint;
  v_groups jsonb;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acceso denegado.';
  END IF;

  SELECT COUNT(*) INTO v_total
  FROM (
    SELECT o.id
    FROM public.obligations o
    JOIN public.taxpayers t ON t.id = o.taxpayer_id
    JOIN public.payments p ON p.obligation_id = o.id
    WHERE (COALESCE(p_status, 'all') = 'all' OR p.status = p_status)
      AND (
        v_search = ''
        OR lower(t.full_name) LIKE '%' || v_search || '%'
        OR t.doc_number LIKE '%' || v_search || '%'
        OR lower(o.planilla_code) LIKE '%' || v_search || '%'
        OR lower(o.concept) LIKE '%' || v_search || '%'
        OR lower(p.reference_number) LIKE '%' || v_search || '%'
      )
    GROUP BY o.id
  ) cnt;

  SELECT COALESCE(jsonb_agg(grp), '[]'::jsonb) INTO v_groups
  FROM (
    SELECT jsonb_build_object(
      'obligation_id', o.id,
      'planilla_code', o.planilla_code,
      'concept', o.concept,
      'category', o.category,
      'obligation_amount', o.amount,
      'paid_amount', o.paid_amount,
      'remaining_amount', GREATEST(0, o.amount - o.paid_amount),
      'obligation_status', o.status,
      'due_date', o.due_date,
      'taxpayer', jsonb_build_object(
        'id', t.id,
        'full_name', t.full_name,
        'doc', t.doc_type || '-' || t.doc_number,
        'email', t.email,
        'phone_area_code', t.phone_area_code,
        'phone_number', t.phone_number,
        'municipio', t.municipio,
        'direccion_fiscal', t.direccion_fiscal,
        'credit_balance', t.credit_balance,
        'tax_status', t.tax_status
      ),
      'payments', (
        SELECT COALESCE(jsonb_agg(to_jsonb(px) ORDER BY px.created_at DESC), '[]'::jsonb)
        FROM public.payments px
        WHERE px.obligation_id = o.id
          AND (COALESCE(p_status, 'all') = 'all' OR px.status = p_status)
      )
    ) AS grp
    FROM public.obligations o
    JOIN public.taxpayers t ON t.id = o.taxpayer_id
    JOIN public.payments p ON p.obligation_id = o.id
    WHERE (COALESCE(p_status, 'all') = 'all' OR p.status = p_status)
      AND (
        v_search = ''
        OR lower(t.full_name) LIKE '%' || v_search || '%'
        OR t.doc_number LIKE '%' || v_search || '%'
        OR lower(o.planilla_code) LIKE '%' || v_search || '%'
        OR lower(o.concept) LIKE '%' || v_search || '%'
        OR lower(p.reference_number) LIKE '%' || v_search || '%'
      )
    GROUP BY o.id, t.id
    ORDER BY MAX(p.created_at) DESC
    LIMIT v_limit OFFSET v_offset
  ) sub;

  RETURN jsonb_build_object('total', v_total, 'page', GREATEST(1, p_page), 'page_size', v_limit, 'items', v_groups);
END;
$$;

-- 6.17 Ranking de Deudores con Filtro Triple real (Municipio + Categoría + Estatus)
CREATE OR REPLACE FUNCTION public.get_debtor_ranking(
  p_municipio text DEFAULT 'all',
  p_category text DEFAULT 'all',
  p_status text DEFAULT 'all',
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_offset integer := GREATEST(0, (COALESCE(p_page, 1) - 1) * LEAST(50, GREATEST(1, COALESCE(p_page_size, 10))));
  v_limit integer := LEAST(50, GREATEST(1, COALESCE(p_page_size, 10)));
  v_total bigint;
  v_items jsonb;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acceso denegado.';
  END IF;

  WITH debtor_base AS (
    SELECT
      t.id,
      t.full_name,
      t.doc_type || '-' || t.doc_number AS doc,
      t.municipio,
      t.tax_status,
      t.phone_area_code || '-' || t.phone_number AS phone,
      COALESCE(SUM(GREATEST(0, o.amount - o.paid_amount)), 0) AS obligations_debt,
      CASE WHEN COALESCE(p_category, 'all') = 'all' THEN COALESCE(t.assigned_debt, 0) ELSE 0 END AS manual_debt,
      COALESCE(array_agg(DISTINCT o.category) FILTER (WHERE o.category IS NOT NULL), ARRAY[]::text[]) AS categories,
      COUNT(o.id) FILTER (WHERE o.status IN ('pending', 'partial', 'expired')) AS open_obligations,
      COUNT(o.id) FILTER (WHERE o.status = 'expired') AS expired_count
    FROM public.taxpayers t
    LEFT JOIN public.obligations o
      ON o.taxpayer_id = t.id
      AND o.status IN ('pending', 'partial', 'expired')
      AND (COALESCE(p_category, 'all') = 'all' OR o.category = p_category)
    WHERE t.role = 'contribuyente'
      AND (COALESCE(p_municipio, 'all') = 'all' OR t.municipio = p_municipio)
      AND (
        COALESCE(p_status, 'all') = 'all'
        OR (p_status = 'expired' AND EXISTS (SELECT 1 FROM public.obligations ox WHERE ox.taxpayer_id = t.id AND ox.status = 'expired'))
        OR t.tax_status = p_status
      )
    GROUP BY t.id
    HAVING (COALESCE(SUM(GREATEST(0, o.amount - o.paid_amount)), 0) +
            CASE WHEN COALESCE(p_category, 'all') = 'all' THEN COALESCE(t.assigned_debt, 0) ELSE 0 END) > 0
  )
  SELECT COUNT(*) INTO v_total FROM debtor_base;

  WITH debtor_base AS (
    SELECT
      t.id,
      t.full_name,
      t.doc_type || '-' || t.doc_number AS doc,
      t.municipio,
      t.tax_status,
      t.phone_area_code || '-' || t.phone_number AS phone,
      COALESCE(SUM(GREATEST(0, o.amount - o.paid_amount)), 0) AS obligations_debt,
      CASE WHEN COALESCE(p_category, 'all') = 'all' THEN COALESCE(t.assigned_debt, 0) ELSE 0 END AS manual_debt,
      COALESCE(array_agg(DISTINCT o.category) FILTER (WHERE o.category IS NOT NULL), ARRAY[]::text[]) AS categories,
      COUNT(o.id) FILTER (WHERE o.status IN ('pending', 'partial', 'expired')) AS open_obligations,
      COUNT(o.id) FILTER (WHERE o.status = 'expired') AS expired_count
    FROM public.taxpayers t
    LEFT JOIN public.obligations o
      ON o.taxpayer_id = t.id
      AND o.status IN ('pending', 'partial', 'expired')
      AND (COALESCE(p_category, 'all') = 'all' OR o.category = p_category)
    WHERE t.role = 'contribuyente'
      AND (COALESCE(p_municipio, 'all') = 'all' OR t.municipio = p_municipio)
      AND (
        COALESCE(p_status, 'all') = 'all'
        OR (p_status = 'expired' AND EXISTS (SELECT 1 FROM public.obligations ox WHERE ox.taxpayer_id = t.id AND ox.status = 'expired'))
        OR t.tax_status = p_status
      )
    GROUP BY t.id
    HAVING (COALESCE(SUM(GREATEST(0, o.amount - o.paid_amount)), 0) +
            CASE WHEN COALESCE(p_category, 'all') = 'all' THEN COALESCE(t.assigned_debt, 0) ELSE 0 END) > 0
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', id,
    'full_name', full_name,
    'doc', doc,
    'municipio', municipio,
    'tax_status', tax_status,
    'phone', phone,
    'obligations_debt', obligations_debt,
    'manual_debt', manual_debt,
    'total_debt', obligations_debt + manual_debt,
    'categories', categories,
    'open_obligations', open_obligations,
    'expired_count', expired_count
  )), '[]'::jsonb) INTO v_items
  FROM (
    SELECT * FROM debtor_base
    ORDER BY (obligations_debt + manual_debt) DESC
    LIMIT v_limit OFFSET v_offset
  ) ranked;

  RETURN jsonb_build_object('total', v_total, 'page', GREATEST(1, p_page), 'page_size', v_limit, 'items', v_items);
END;
$$;

-- 6.18 Auditoría paginada y enriquecida (sin exponer UUIDs crudos, incluye Cédula/RIF)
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

  -- Omitir campos internos innecesarios
  v_result := v_result - 'auth_user_id' - 'expo_push_token';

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
    SELECT planilla_code || ' — ' || concept INTO v_label
    FROM public.obligations WHERE id = v_val::uuid LIMIT 1;
    IF v_label IS NOT NULL THEN
      v_result := (v_result - 'obligation_id') || jsonb_build_object('obligacion', v_label);
    END IF;
  END IF;

  IF v_result ? 'catalog_item_id' AND (v_result->>'catalog_item_id') ~ '^[0-9a-fA-F\-]{36}$' THEN
    v_val := v_result->>'catalog_item_id';
    SELECT code || ' — ' || name INTO v_label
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

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_audit_logs_enriched(
  p_table_name text DEFAULT 'all',
  p_action text DEFAULT 'all',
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
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acceso denegado: solo administradores pueden consultar la auditoría.';
  END IF;

  SELECT COUNT(*) INTO v_total
  FROM public.audit_logs a
  WHERE (COALESCE(p_table_name, 'all') = 'all' OR a.table_name = p_table_name)
    AND (COALESCE(p_action, 'all') = 'all' OR a.action = p_action)
    AND (
      v_search = ''
      OR lower(COALESCE(a.actor_name, '')) LIKE '%' || v_search || '%'
      OR lower(COALESCE(a.actor_doc, '')) LIKE '%' || v_search || '%'
      OR lower(a.table_name) LIKE '%' || v_search || '%'
    );

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb) INTO v_items
  FROM (
    SELECT jsonb_build_object(
      'id', a.id,
      'actor_name', COALESCE(a.actor_name, 'Sistema SETA'),
      'actor_doc', COALESCE(a.actor_doc, 'SISTEMA'),
      'table_name', a.table_name,
      'action', a.action,
      'old_data', public.resolve_audit_json(a.old_data),
      'new_data', public.resolve_audit_json(a.new_data),
      'created_at', a.created_at
    ) AS item
    FROM public.audit_logs a
    WHERE (COALESCE(p_table_name, 'all') = 'all' OR a.table_name = p_table_name)
      AND (COALESCE(p_action, 'all') = 'all' OR a.action = p_action)
      AND (
        v_search = ''
        OR lower(COALESCE(a.actor_name, '')) LIKE '%' || v_search || '%'
        OR lower(COALESCE(a.actor_doc, '')) LIKE '%' || v_search || '%'
        OR lower(a.table_name) LIKE '%' || v_search || '%'
      )
    ORDER BY a.created_at DESC
    LIMIT v_limit OFFSET v_offset
  ) sub;

  RETURN jsonb_build_object('total', v_total, 'page', GREATEST(1, p_page), 'page_size', v_limit, 'items', v_items);
END;
$$;

-- 6.19 Reportes multifiltro (PDF / XLSX)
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
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acceso denegado.';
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

-- 6.20 Privilegios explícitos de ejecución (REVOKE FROM PUBLIC por seguridad)
REVOKE ALL ON FUNCTION public.check_registration_availability(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_registration_availability(text, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_email_by_identifier(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_email_by_identifier(text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.aprobar_pago_transaccional(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aprobar_pago_transaccional(uuid, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.rechazar_pago_transaccional(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rechazar_pago_transaccional(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.registrar_pago_completo(uuid, uuid, uuid, text, text, text, numeric, text, text, text, date, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_pago_completo(uuid, uuid, uuid, text, text, text, numeric, text, text, text, date, text, text, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.aplicar_credito_a_obligacion(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aplicar_credito_a_obligacion(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.sync_expired_obligations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_expired_obligations() TO authenticated;

REVOKE ALL ON FUNCTION public.apply_late_fee_to_obligation(uuid, numeric, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_late_fee_to_obligation(uuid, numeric, date) TO authenticated;

REVOKE ALL ON FUNCTION public.create_insitu_taxpayer(text, text, text, text, text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_insitu_taxpayer(text, text, text, text, text, text, text, text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.create_obligation_admin(uuid, uuid, text, text, numeric, date, date, boolean, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_obligation_admin(uuid, uuid, text, text, numeric, date, date, boolean, text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.verify_taxpayer_qr(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_taxpayer_qr(text) TO authenticated;

REVOKE ALL ON FUNCTION public.toggle_collector_status(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.toggle_collector_status(uuid, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.get_taxpayers_paginated(text, text, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_taxpayers_paginated(text, text, text, text, integer, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.get_taxpayer_summary(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_taxpayer_summary(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.get_obligations_paginated(uuid, text, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_obligations_paginated(uuid, text, text, text, integer, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.get_payments_grouped_paginated(text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_payments_grouped_paginated(text, text, integer, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.get_debtor_ranking(text, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_debtor_ranking(text, text, text, integer, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.get_audit_logs_enriched(text, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_audit_logs_enriched(text, text, text, integer, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.get_report_data(text, date, date, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_report_data(text, date, date, text, text, text, text) TO authenticated;
