-- =============================================================================
-- SETA Aragua (app-seta) - Optimización de RPCs, Filtro Triple y Auditoría
-- Migración: 005_audit_polish_rpcs.sql
-- =============================================================================

-- 1. Estadísticas agregadas del Dashboard Admin en PostgreSQL (evita descargar miles de filas)
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_stats()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pending_payments bigint := 0;
  v_total_users bigint := 0;
  v_expired_obligations bigint := 0;
  v_total_approved_bs numeric(14,2) := 0;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Acceso denegado.';
  END IF;

  PERFORM public.sync_expired_obligations();

  SELECT COUNT(*) INTO v_pending_payments
  FROM public.payments
  WHERE status = 'pending';

  SELECT COUNT(*) INTO v_total_users
  FROM public.taxpayers;

  SELECT COUNT(*) INTO v_expired_obligations
  FROM public.obligations
  WHERE status = 'expired';

  SELECT COALESCE(SUM(amount), 0) INTO v_total_approved_bs
  FROM public.payments
  WHERE status = 'approved';

  RETURN jsonb_build_object(
    'pending_payments', v_pending_payments,
    'total_users', v_total_users,
    'expired_obligations', v_expired_obligations,
    'total_approved_bs', v_total_approved_bs
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_dashboard_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_stats() TO authenticated;

-- 2. Deuda pendiente consolidada real del contribuyente (sin límite de 5 filas)
CREATE OR REPLACE FUNCTION public.get_taxpayer_pending_debt(p_taxpayer_id uuid)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := public.get_my_taxpayer_id();
  v_total numeric(14,2) := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión.';
  END IF;

  IF NOT public.is_staff() AND p_taxpayer_id <> v_caller_id THEN
    RAISE EXCEPTION 'Acceso denegado.';
  END IF;

  SELECT COALESCE(SUM(GREATEST(0, amount - paid_amount)), 0)
    INTO v_total
  FROM public.obligations
  WHERE taxpayer_id = p_taxpayer_id
    AND status IN ('pending', 'partial', 'expired');

  RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.get_taxpayer_pending_debt(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_taxpayer_pending_debt(uuid) TO authenticated;

-- 3. Corrección de filtro triple en Ranking de Deudores (status='expired' + category)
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
        OR (
          p_status = 'expired'
          AND EXISTS (
            SELECT 1 FROM public.obligations ox
            WHERE ox.taxpayer_id = t.id
              AND ox.status = 'expired'
              AND (COALESCE(p_category, 'all') = 'all' OR ox.category = p_category)
          )
        )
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
        OR (
          p_status = 'expired'
          AND EXISTS (
            SELECT 1 FROM public.obligations ox
            WHERE ox.taxpayer_id = t.id
              AND ox.status = 'expired'
              AND (COALESCE(p_category, 'all') = 'all' OR ox.category = p_category)
          )
        )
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

-- 4. Resolver también UUIDs de créditos y configuración en Auditoría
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
