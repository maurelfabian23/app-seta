// src/services/adminService.ts
import { supabase } from './supabase';
import { isDeviceOnline, isNetworkError, offlineActionQueue } from './offlineActionQueue';
import {
  AuditLogEntry,
  DebtorRankingItem,
  DocType,
  PaginatedResult,
  PaymentObligationGroup,
  PaymentRecord,
  ReportResult,
  TaxStatus,
  TaxpayerSummary,
  UserProfile,
  UserRole,
} from '../types';

export const adminService = {
  async getDashboardStats() {
    const { data, error } = await supabase.rpc('get_admin_dashboard_stats');
    if (error) throw new Error(error.message || 'Error obteniendo estadísticas.');
    const stats = (data || {}) as Record<string, any>;
    return {
      pendingPayments: Number(stats.pending_payments) || 0,
      totalUsers: Number(stats.total_users) || 0,
      expiredObligations: Number(stats.expired_obligations) || 0,
      totalApprovedBs: Number(stats.total_approved_bs) || 0,
    };
  },

  async getPaymentsGroupedPaginated(params: {
    status?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<PaymentObligationGroup>> {
    const { data, error } = await supabase.rpc('get_payments_grouped_paginated', {
      p_status: params.status || 'pending',
      p_search: params.search || '',
      p_page: params.page || 1,
      p_page_size: params.pageSize || 10,
    });
    if (error) throw new Error(error.message || 'Error obteniendo pagos.');
    return data as PaginatedResult<PaymentObligationGroup>;
  },

  async approvePayment(paymentId: string, adminId?: string): Promise<{
    payment_id: string;
    obligation_id: string;
    obligation_status: string;
    receipt_serial: string;
    applied_amount: number;
    credit_generated: number;
    new_credit_balance: number;
    _queuedOffline?: boolean;
  }> {
    const queueIt = async () => {
      await offlineActionQueue.enqueue(
        'approve_payment',
        'Aprobar pago en conciliación',
        { paymentId, adminId: adminId || null }
      );
      return {
        payment_id: paymentId,
        obligation_id: '',
        obligation_status: 'pending',
        receipt_serial: 'PENDIENTE-SYNC',
        applied_amount: 0,
        credit_generated: 0,
        new_credit_balance: 0,
        _queuedOffline: true,
      };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { data, error } = await supabase.rpc('aprobar_pago_transaccional', {
        p_payment_id: paymentId,
        p_admin_id: adminId || null,
      });
      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw new Error(error.message || 'No se pudo aprobar el pago.');
      }
      return data as any;
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  async rejectPayment(paymentId: string, reason?: string) {
    const finalReason = reason || 'Comprobante rechazado en conciliación.';
    const queueIt = async () => {
      await offlineActionQueue.enqueue(
        'reject_payment',
        'Rechazar pago en conciliación',
        { paymentId, reason: finalReason }
      );
      return { _queuedOffline: true };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { data, error } = await supabase.rpc('rechazar_pago_transaccional', {
        p_payment_id: paymentId,
        p_reason: finalReason,
      });
      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw new Error(error.message || 'No se pudo rechazar el pago.');
      }
      return data;
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  async getTaxpayersPaginated(params: {
    role?: string;
    status?: string;
    municipio?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<UserProfile>> {
    const { data, error } = await supabase.rpc('get_taxpayers_paginated', {
      p_role: params.role || 'all',
      p_status: params.status || 'all',
      p_municipio: params.municipio || 'all',
      p_search: params.search || '',
      p_page: params.page || 1,
      p_page_size: params.pageSize || 12,
    });
    if (error) throw new Error(error.message || 'Error obteniendo contribuyentes.');
    return data as PaginatedResult<UserProfile>;
  },

  async createInsituTaxpayer(params: {
    doc_type: DocType;
    doc_number: string;
    full_name: string;
    phone_area_code: string;
    phone_number: string;
    municipio: string;
    parroquia?: string;
    direccion_fiscal: string;
    email?: string;
    representante_legal?: string;
    cedula_representante?: string;
  }) {
    const queueIt = async () => {
      await offlineActionQueue.enqueue(
        'create_insitu_taxpayer',
        `Registrar contribuyente ${params.doc_type}-${params.doc_number}`,
        params
      );
      return { _queuedOffline: true };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { data, error } = await supabase.rpc('create_insitu_taxpayer', {
        p_doc_type: params.doc_type,
        p_doc_number: params.doc_number,
        p_full_name: params.full_name,
        p_phone_area_code: params.phone_area_code,
        p_phone_number: params.phone_number,
        p_municipio: params.municipio,
        p_parroquia: params.parroquia || null,
        p_direccion_fiscal: params.direccion_fiscal,
        p_email: params.email || null,
        p_representante_legal: params.representante_legal || null,
        p_cedula_representante: params.cedula_representante || null,
      });
      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw new Error(error.message || 'No se pudo registrar el contribuyente in situ.');
      }
      return data;
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  async regenerateInsituClaimCode(taxpayerId: string): Promise<{
    id: string;
    doc: string;
    full_name: string;
    claim_code: string;
    claim_expires_at: string;
  }> {
    const { data, error } = await supabase.rpc('regenerate_insitu_claim_code', {
      p_taxpayer_id: taxpayerId,
    });
    if (error) throw new Error(error.message || 'No se pudo regenerar el código de activación.');
    return data as {
      id: string;
      doc: string;
      full_name: string;
      claim_code: string;
      claim_expires_at: string;
    };
  },

  async getTaxpayerSummary(taxpayerId: string, period: 'weekly' | 'monthly' | 'all'): Promise<TaxpayerSummary> {
    const { data, error } = await supabase.rpc('get_taxpayer_summary', {
      p_taxpayer_id: taxpayerId,
      p_period: period,
    });
    if (error) throw new Error(error.message || 'Error obteniendo resumen tributario.');
    return data as TaxpayerSummary;
  },

  async getTaxpayerPaymentsWithObligation(taxpayerId: string) {
    const { data, error } = await supabase
      .from('payments')
      .select('*, obligation:obligations(id, planilla_code, concept, category, amount, paid_amount, status)')
      .eq('taxpayer_id', taxpayerId)
      .order('created_at', { ascending: false })
      .limit(30);
    if (error) throw error;
    return (data || []) as Array<PaymentRecord & { obligation: any }>;
  },

  async updateUserRole(userId: string, newRole: UserRole) {
    const { error } = await supabase
      .from('taxpayers')
      .update({ role: newRole, updated_at: new Date().toISOString() })
      .eq('id', userId);
    if (error) throw error;
  },

  async updateTaxpayerStatus(userId: string, newStatus: TaxStatus): Promise<{ _queuedOffline?: boolean }> {
    const queueIt = async () => {
      await offlineActionQueue.enqueue(
        'update_taxpayer_status',
        `Cambiar estatus de contribuyente a ${newStatus}`,
        { userId, newStatus }
      );
      return { _queuedOffline: true };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { error } = await supabase
        .from('taxpayers')
        .update({
          tax_status: newStatus,
          is_active: newStatus !== 'inactivo',
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId);
      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw error;
      }
      return {};
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  async assignDebt(taxpayerId: string, amount: number, description: string): Promise<{ _queuedOffline?: boolean }> {
    const queueIt = async () => {
      await offlineActionQueue.enqueue(
        'assign_debt',
        `Asignar deuda Bs. ${amount.toFixed(2)}`,
        { taxpayerId, amount, description }
      );
      return { _queuedOffline: true };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { error } = await supabase
        .from('taxpayers')
        .update({
          assigned_debt: amount,
          debt_description: description,
          tax_status: amount > 0 ? 'deudor' : 'solvente',
          updated_at: new Date().toISOString(),
        })
        .eq('id', taxpayerId);
      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw error;
      }
      return {};
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  async reviewTaxpayerKyc(taxpayerId: string, status: TaxStatus, isVerified: boolean): Promise<{ _queuedOffline?: boolean }> {
    const queueIt = async () => {
      await offlineActionQueue.enqueue(
        'review_taxpayer_kyc',
        isVerified ? 'Aprobar verificación KYC' : 'Observar verificación KYC',
        { taxpayerId, status, isVerified }
      );
      return { _queuedOffline: true };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { error } = await supabase
        .from('taxpayers')
        .update({
          tax_status: status,
          is_verified: isVerified,
          ritea_completed: isVerified,
          updated_at: new Date().toISOString(),
        })
        .eq('id', taxpayerId);
      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw error;
      }
      return {};
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  async toggleCollectorStatus(userId: string, isActive: boolean) {
    const queueIt = async () => {
      await offlineActionQueue.enqueue(
        'toggle_collector_status',
        isActive ? 'Activar recaudador' : 'Desactivar recaudador',
        { userId, isActive }
      );
      return { _queuedOffline: true };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { data, error } = await supabase.rpc('toggle_collector_status', {
        p_user_id: userId,
        p_is_active: isActive,
      });
      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw new Error(error.message || 'No se pudo cambiar el estatus del recaudador.');
      }
      return data;
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  async getDebtorRanking(params: {
    municipio?: string;
    category?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<DebtorRankingItem>> {
    const { data, error } = await supabase.rpc('get_debtor_ranking', {
      p_municipio: params.municipio || 'all',
      p_category: params.category || 'all',
      p_status: params.status || 'all',
      p_page: params.page || 1,
      p_page_size: params.pageSize || 8,
    });
    if (error) throw new Error(error.message || 'Error obteniendo ranking de deudores.');
    return data as PaginatedResult<DebtorRankingItem>;
  },

  async getAuditLogsEnriched(params: {
    tableName?: string;
    action?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<AuditLogEntry>> {
    const { data, error } = await supabase.rpc('get_audit_logs_enriched', {
      p_table_name: params.tableName || 'all',
      p_action: params.action || 'all',
      p_search: params.search || '',
      p_page: params.page || 1,
      p_page_size: params.pageSize || 12,
    });
    if (error) throw new Error(error.message || 'Error obteniendo logs de auditoría.');
    return data as PaginatedResult<AuditLogEntry>;
  },

  async getReportData(params: {
    reportType: 'obligaciones' | 'pagos' | 'contribuyentes';
    dateFrom?: string | null;
    dateTo?: string | null;
    municipio?: string;
    category?: string;
    status?: string;
    search?: string;
  }): Promise<ReportResult> {
    const { data, error } = await supabase.rpc('get_report_data', {
      p_report_type: params.reportType,
      p_date_from: params.dateFrom || null,
      p_date_to: params.dateTo || null,
      p_municipio: params.municipio || 'all',
      p_category: params.category || 'all',
      p_status: params.status || 'all',
      p_search: params.search || '',
    });
    if (error) throw new Error(error.message || 'No se pudo generar el reporte.');
    return data as ReportResult;
  },
};
