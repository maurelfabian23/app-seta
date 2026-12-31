-- =============================================================================
-- SETA Aragua (app-seta) - Endurecimiento de Seguridad y Políticas RLS
-- Migración: 004_security_hardening.sql
-- =============================================================================

-- Revocar EXECUTE de anon en todas las funciones internas/autenticadas
REVOKE ALL ON FUNCTION public.get_my_taxpayer_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_my_account_active() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_audit_event() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_tax_catalog_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.recalculate_taxpayer_status(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.resolve_audit_json(jsonb) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_my_taxpayer_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_my_account_active() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.aprobar_pago_transaccional(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rechazar_pago_transaccional(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.registrar_pago_completo(uuid, uuid, uuid, text, text, text, numeric, text, text, text, date, text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.aplicar_credito_a_obligacion(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sync_expired_obligations() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.apply_late_fee_to_obligation(uuid, numeric, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_insitu_taxpayer(text, text, text, text, text, text, text, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_obligation_admin(uuid, uuid, text, text, numeric, date, date, boolean, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.verify_taxpayer_qr(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.toggle_collector_status(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_taxpayers_paginated(text, text, text, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_taxpayer_summary(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_obligations_paginated(uuid, text, text, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_payments_grouped_paginated(text, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_debtor_ranking(text, text, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_audit_logs_enriched(text, text, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_report_data(text, date, date, text, text, text, text) FROM PUBLIC, anon;

-- Eliminar solapamiento de políticas permisivas (SELECT/UPDATE)
DROP POLICY IF EXISTS "taxpayers_admin_manage" ON public.taxpayers;
DROP POLICY IF EXISTS "taxpayers_update_own_safe" ON public.taxpayers;
DROP POLICY IF EXISTS "taxpayers_admin_insert" ON public.taxpayers;
DROP POLICY IF EXISTS "taxpayers_update_own_or_admin" ON public.taxpayers;
DROP POLICY IF EXISTS "taxpayers_admin_delete" ON public.taxpayers;
CREATE POLICY "taxpayers_admin_insert" ON public.taxpayers FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "taxpayers_update_own_or_admin" ON public.taxpayers FOR UPDATE TO authenticated USING (auth_user_id = (select auth.uid()) OR public.is_admin()) WITH CHECK (auth_user_id = (select auth.uid()) OR public.is_admin());
CREATE POLICY "taxpayers_admin_delete" ON public.taxpayers FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "tax_settings_admin_write" ON public.tax_settings;
CREATE POLICY "tax_settings_admin_insert" ON public.tax_settings FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "tax_settings_admin_update" ON public.tax_settings FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "tax_settings_admin_delete" ON public.tax_settings FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "tax_catalog_admin_write" ON public.tax_catalog;
CREATE POLICY "tax_catalog_admin_insert" ON public.tax_catalog FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "tax_catalog_admin_update" ON public.tax_catalog FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "tax_catalog_admin_delete" ON public.tax_catalog FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "obligations_staff_manage" ON public.obligations;
CREATE POLICY "obligations_staff_insert" ON public.obligations FOR INSERT TO authenticated WITH CHECK (public.is_staff());
CREATE POLICY "obligations_staff_update" ON public.obligations FOR UPDATE TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
CREATE POLICY "obligations_staff_delete" ON public.obligations FOR DELETE TO authenticated USING (public.is_staff());

DROP POLICY IF EXISTS "payments_admin_manage" ON public.payments;
CREATE POLICY "payments_admin_insert" ON public.payments FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "payments_admin_update" ON public.payments FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "payments_admin_delete" ON public.payments FOR DELETE TO authenticated USING (public.is_admin());
