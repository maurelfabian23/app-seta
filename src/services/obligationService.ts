// src/services/obligationService.ts
import { supabase } from './supabase';
import { Obligation, PaginatedResult, PaymentMethod } from '../types';
import { isDeviceOnline, isNetworkError, offlineActionQueue } from './offlineActionQueue';

export const obligationService = {
  async getObligationsPaginated(params: {
    taxpayerId?: string | null;
    status?: string;
    category?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<Obligation>> {
    const { data, error } = await supabase.rpc('get_obligations_paginated', {
      p_taxpayer_id: params.taxpayerId || null,
      p_status: params.status || 'all',
      p_category: params.category || 'all',
      p_search: params.search || '',
      p_page: params.page || 1,
      p_page_size: params.pageSize || 12,
    });

    if (error) throw new Error(error.message || 'No se pudieron obtener las obligaciones.');
    return data as PaginatedResult<Obligation>;
  },

  async createObligationAdmin(params: {
    taxpayerId: string;
    catalogItemId?: string | null;
    category: string;
    concept: string;
    amount: number;
    issuedAtISO: string;
    dueDateISO: string;
    registerPaymentNow: boolean;
    period?: string | null;
    referenceCode?: string | null;
    paymentMethod?: PaymentMethod;
    bankCode?: string | null;
  }) {
    const queueIt = async () => {
      await offlineActionQueue.enqueue(
        'create_obligation_admin',
        `Emitir obligación: ${params.concept.slice(0, 48)}`,
        params
      );
      return { _queuedOffline: true };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { data, error } = await supabase.rpc('create_obligation_admin', {
        p_taxpayer_id: params.taxpayerId,
        p_catalog_item_id: params.catalogItemId || null,
        p_category: params.category,
        p_concept: params.concept,
        p_amount: params.amount,
        p_issued_at: params.issuedAtISO,
        p_due_date: params.dueDateISO,
        p_register_payment_now: params.registerPaymentNow,
        p_period: params.registerPaymentNow ? params.period || null : null,
        p_reference_code: params.registerPaymentNow ? params.referenceCode || null : null,
        p_payment_method: params.paymentMethod || 'efectivo',
        p_bank_code: params.bankCode || null,
      });

      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw new Error(error.message || 'No se pudo crear la obligación.');
      }
      return data;
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  async applyLateFee(obligationId: string, lateFee: number, newDueDateISO?: string | null) {
    const queueIt = async () => {
      await offlineActionQueue.enqueue(
        'apply_late_fee',
        `Aplicar recargo de Bs. ${lateFee.toFixed(2)}`,
        { obligationId, lateFee, newDueDateISO: newDueDateISO || null }
      );
      return { _queuedOffline: true };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { data, error } = await supabase.rpc('apply_late_fee_to_obligation', {
        p_obligation_id: obligationId,
        p_late_fee: lateFee,
        p_new_due_date: newDueDateISO || null,
      });
      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw new Error(error.message || 'No se pudo aplicar el recargo.');
      }
      return data;
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  async cancelObligation(obligationId: string): Promise<{ _queuedOffline?: boolean }> {
    const queueIt = async () => {
      await offlineActionQueue.enqueue(
        'cancel_obligation',
        'Anular obligación tributaria',
        { obligationId }
      );
      return { _queuedOffline: true };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { error } = await supabase
        .from('obligations')
        .update({ status: 'rejected', updated_at: new Date().toISOString() })
        .eq('id', obligationId);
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

  async applyCreditToObligation(obligationId: string): Promise<{
    applied_amount: number;
    receipt_serial: string;
    obligation_status: string;
    remaining_credit: number;
    _queuedOffline?: boolean;
  }> {
    const queueIt = async () => {
      await offlineActionQueue.enqueue(
        'apply_credit_to_obligation',
        'Aplicar saldo a favor a obligación',
        { obligationId }
      );
      return {
        applied_amount: 0,
        receipt_serial: 'PENDIENTE-SYNC',
        obligation_status: 'pending',
        remaining_credit: 0,
        _queuedOffline: true,
      };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { data, error } = await supabase.rpc('aplicar_credito_a_obligacion', {
        p_obligation_id: obligationId,
      });
      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw new Error(error.message || 'No se pudo aplicar el saldo a favor.');
      }
      return data as {
        applied_amount: number;
        receipt_serial: string;
        obligation_status: string;
        remaining_credit: number;
      };
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  async syncExpired(): Promise<number> {
    if (!(await isDeviceOnline())) return 0;
    const { data, error } = await supabase.rpc('sync_expired_obligations');
    if (error) return 0;
    return Number(data) || 0;
  },

  async getTaxpayerPendingDebt(taxpayerId: string): Promise<number> {
    const { data, error } = await supabase.rpc('get_taxpayer_pending_debt', {
      p_taxpayer_id: taxpayerId,
    });
    if (error) throw new Error(error.message || 'No se pudo consultar la deuda consolidada.');
    return Number(data) || 0;
  },

  async getObligationById(id: string): Promise<Obligation | null> {
    const { data, error } = await supabase
      .from('obligations')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error || !data) return null;
    return data as Obligation;
  },
};
