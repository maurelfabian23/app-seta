// src/services/offlineActionQueue.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { supabase } from './supabase';
import { offlineSyncService } from './offlineSyncService';
import { queryClient } from '../lib/queryClient';

export type OfflineActionType =
  | 'update_ritea_profile'
  | 'update_own_profile'
  | 'apply_credit_to_obligation'
  | 'mark_notification_read'
  | 'mark_all_notifications_read'
  | 'record_fiscal_inspection'
  | 'approve_payment'
  | 'reject_payment'
  | 'create_obligation_admin'
  | 'apply_late_fee'
  | 'cancel_obligation'
  | 'create_insitu_taxpayer'
  | 'update_taxpayer_status'
  | 'review_taxpayer_kyc'
  | 'assign_debt'
  | 'toggle_collector_status'
  | 'update_bcv_rate'
  | 'create_catalog_item'
  | 'update_catalog_item';

export interface OfflineActionItem {
  id: string;
  owner_auth_user_id?: string | null;
  type: OfflineActionType;
  label: string;
  payload: Record<string, any>;
  status: 'pending' | 'syncing' | 'failed';
  error_message?: string;
  created_at: string;
}

const OFFLINE_ACTION_QUEUE_KEY = '@seta_offline_action_queue_v1';

let isActionSyncing = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch (_) {}
  });
}

export function subscribeOfflineQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function isDeviceOnline(): Promise<boolean> {
  try {
    const net = await NetInfo.fetch();
    return Boolean(net.isConnected && net.isInternetReachable !== false);
  } catch {
    return true;
  }
}

export function isNetworkError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('network request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('fetcherror') ||
    msg.includes('network error') ||
    msg.includes('load failed') ||
    msg.includes('the internet connection appears to be offline') ||
    msg.includes('timed out') ||
    msg.includes('aborted')
  );
}

async function readActionQueue(): Promise<OfflineActionItem[]> {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_ACTION_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineActionItem[]) : [];
  } catch (err) {
    console.warn('[OfflineActions] Error leyendo cola:', err);
    return [];
  }
}

async function writeActionQueue(queue: OfflineActionItem[]): Promise<void> {
  try {
    await AsyncStorage.setItem(OFFLINE_ACTION_QUEUE_KEY, JSON.stringify(queue));
  } catch (err) {
    console.warn('[OfflineActions] Error guardando cola:', err);
  }
  notifyListeners();
}

async function updateActionStatus(
  id: string,
  status: OfflineActionItem['status'],
  error_message?: string
) {
  const queue = await readActionQueue();
  const next = queue.map((item) =>
    item.id === id ? { ...item, status, error_message } : item
  );
  await writeActionQueue(next);
}

async function uploadKycImageIfLocal(
  taxpayerId: string,
  localUri?: string | null,
  mimeType?: string | null
): Promise<string | null> {
  if (!localUri) return null;
  if (localUri.startsWith('http://') || localUri.startsWith('https://') || localUri.startsWith('kyc_documents:')) {
    return localUri;
  }
  const { uploadPrivateStorageFile } = await import('../utils/storageHelper');
  return uploadPrivateStorageFile({
    bucket: 'kyc_documents',
    localUri,
    filePrefix: `kyc_${taxpayerId}`,
    mimeType,
    upsert: true,
  });
}

async function executeQueuedAction(item: OfflineActionItem): Promise<void> {
  const p = item.payload;
  const now = new Date().toISOString();

  switch (item.type) {
    case 'update_ritea_profile': {
      let rifDocUrl = p.data?.rif_document_url || '';
      if (p.localKycUri) {
        const uploaded = await uploadKycImageIfLocal(
          p.taxpayerId,
          p.localKycUri,
          p.localKycMime
        );
        if (uploaded) rifDocUrl = uploaded;
      }
      const { error } = await supabase
        .from('taxpayers')
        .update({
          ...p.data,
          rif_document_url: rifDocUrl || p.data?.rif_document_url || null,
          ritea_completed: true,
          updated_at: now,
        })
        .eq('id', p.taxpayerId);
      if (error) throw error;
      return;
    }

    case 'update_own_profile': {
      const { error } = await supabase
        .from('taxpayers')
        .update({
          full_name: p.data.full_name,
          razon_social: p.data.full_name,
          phone_area_code: p.data.phone_area_code,
          phone_number: p.data.phone_number,
          municipio: p.data.municipio,
          direccion_fiscal: p.data.direccion_fiscal,
          updated_at: now,
        })
        .eq('id', p.taxpayerId);
      if (error) throw error;
      return;
    }

    case 'apply_credit_to_obligation': {
      const { error } = await supabase.rpc('aplicar_credito_a_obligacion', {
        p_obligation_id: p.obligationId,
      });
      if (error) throw new Error(error.message || 'No se pudo aplicar el saldo a favor.');
      return;
    }

    case 'mark_notification_read': {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true, read_at: now })
        .eq('id', p.notificationId);
      if (error) throw error;
      return;
    }

    case 'mark_all_notifications_read': {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true, read_at: now })
        .eq('user_id', p.taxpayerId)
        .eq('is_read', false);
      if (error) throw error;
      return;
    }

    case 'record_fiscal_inspection': {
      let obligationId: string | null = null;
      if (p.resultStatus === 'infraccion' && p.createFineObligation && p.fineAmount > 0) {
        const { data: oblRes, error: oblErr } = await supabase.rpc('create_obligation_admin', {
          p_taxpayer_id: p.taxpayerId,
          p_catalog_item_id: null,
          p_category: 'multa',
          p_concept: `Acta de fiscalización: ${String(p.notes || '').trim().slice(0, 140)}`,
          p_amount: p.fineAmount,
          p_issued_at: p.issuedAtISO,
          p_due_date: p.dueDateISO,
          p_register_payment_now: false,
          p_period: null,
          p_reference_code: null,
          p_payment_method: 'efectivo',
          p_bank_code: null,
        });
        if (oblErr) throw new Error(oblErr.message || 'No se pudo emitir la multa.');
        obligationId = (oblRes as any)?.obligation_id || null;
      }

      const { error } = await supabase.from('inspections').insert({
        inspector_id: p.inspectorId,
        taxpayer_id: p.taxpayerId,
        result_status: p.resultStatus,
        notes: p.notes,
        fine_amount: p.fineAmount,
        obligation_id: obligationId,
      });
      if (error) throw error;
      return;
    }

    case 'approve_payment': {
      const { error } = await supabase.rpc('aprobar_pago_transaccional', {
        p_payment_id: p.paymentId,
        p_admin_id: p.adminId || null,
      });
      if (error) throw new Error(error.message || 'No se pudo aprobar el pago.');
      return;
    }

    case 'reject_payment': {
      const { error } = await supabase.rpc('rechazar_pago_transaccional', {
        p_payment_id: p.paymentId,
        p_reason: p.reason || 'Comprobante rechazado en conciliación.',
      });
      if (error) throw new Error(error.message || 'No se pudo rechazar el pago.');
      return;
    }

    case 'create_obligation_admin': {
      const { error } = await supabase.rpc('create_obligation_admin', {
        p_taxpayer_id: p.taxpayerId,
        p_catalog_item_id: p.catalogItemId || null,
        p_category: p.category,
        p_concept: p.concept,
        p_amount: p.amount,
        p_issued_at: p.issuedAtISO,
        p_due_date: p.dueDateISO,
        p_register_payment_now: Boolean(p.registerPaymentNow),
        p_period: p.registerPaymentNow ? p.period || null : null,
        p_reference_code: p.registerPaymentNow ? p.referenceCode || null : null,
        p_payment_method: p.paymentMethod || 'efectivo',
        p_bank_code: p.bankCode || null,
      });
      if (error) throw new Error(error.message || 'No se pudo crear la obligación.');
      return;
    }

    case 'apply_late_fee': {
      const { error } = await supabase.rpc('apply_late_fee_to_obligation', {
        p_obligation_id: p.obligationId,
        p_late_fee: p.lateFee,
        p_new_due_date: p.newDueDateISO || null,
      });
      if (error) throw new Error(error.message || 'No se pudo aplicar el recargo.');
      return;
    }

    case 'cancel_obligation': {
      const { error } = await supabase
        .from('obligations')
        .update({ status: 'rejected', updated_at: now })
        .eq('id', p.obligationId);
      if (error) throw error;
      return;
    }

    case 'create_insitu_taxpayer': {
      const { error } = await supabase.rpc('create_insitu_taxpayer', {
        p_doc_type: p.doc_type,
        p_doc_number: p.doc_number,
        p_full_name: p.full_name,
        p_phone_area_code: p.phone_area_code,
        p_phone_number: p.phone_number,
        p_municipio: p.municipio,
        p_parroquia: p.parroquia || null,
        p_direccion_fiscal: p.direccion_fiscal,
        p_email: p.email || null,
        p_representante_legal: p.representante_legal || null,
        p_cedula_representante: p.cedula_representante || null,
      });
      if (error) throw new Error(error.message || 'No se pudo registrar el contribuyente in situ.');
      return;
    }

    case 'update_taxpayer_status': {
      const { error } = await supabase
        .from('taxpayers')
        .update({
          tax_status: p.newStatus,
          is_active: p.newStatus !== 'inactivo',
          updated_at: now,
        })
        .eq('id', p.userId);
      if (error) throw error;
      return;
    }

    case 'review_taxpayer_kyc': {
      const { error } = await supabase
        .from('taxpayers')
        .update({
          tax_status: p.status,
          is_verified: p.isVerified,
          ritea_completed: p.isVerified,
          updated_at: now,
        })
        .eq('id', p.taxpayerId);
      if (error) throw error;
      return;
    }

    case 'assign_debt': {
      const { error } = await supabase
        .from('taxpayers')
        .update({
          assigned_debt: p.amount,
          debt_description: p.description,
          tax_status: p.amount > 0 ? 'deudor' : 'solvente',
          updated_at: now,
        })
        .eq('id', p.taxpayerId);
      if (error) throw error;
      return;
    }

    case 'toggle_collector_status': {
      const { error } = await supabase.rpc('toggle_collector_status', {
        p_user_id: p.userId,
        p_is_active: p.isActive,
      });
      if (error) throw new Error(error.message || 'No se pudo cambiar el estatus del recaudador.');
      return;
    }

    case 'update_bcv_rate': {
      const { error } = await supabase
        .from('tax_settings')
        .update({
          bcv_rate: p.newRate,
          updated_at: now,
          updated_by: p.adminId || null,
        })
        .eq('id', 'current');
      if (error) throw error;
      return;
    }

    case 'create_catalog_item': {
      const { error } = await supabase.from('tax_catalog').insert([
        {
          ...p.item,
          is_active: p.item.is_active ?? true,
          formula_variables: p.item.formula_variables || [],
        },
      ]);
      if (error) throw error;
      return;
    }

    case 'update_catalog_item': {
      const { error } = await supabase
        .from('tax_catalog')
        .update({ ...p.updates, updated_at: now })
        .eq('id', p.id);
      if (error) throw error;
      return;
    }
  }
}

export const offlineActionQueue = {
  enqueue: async (
    type: OfflineActionType,
    label: string,
    payload: Record<string, any>
  ): Promise<OfflineActionItem> => {
    let ownerAuthUserId: string | null = null;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      ownerAuthUserId = sessionData?.session?.user?.id || null;
    } catch (_) {}

    const item: OfflineActionItem = {
      id: `ACT-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      owner_auth_user_id: ownerAuthUserId,
      type,
      label,
      payload,
      status: 'pending',
      created_at: new Date().toISOString(),
    };
    const queue = await readActionQueue();
    queue.push(item);
    await writeActionQueue(queue);
    return item;
  },

  getAll: async (): Promise<OfflineActionItem[]> => {
    const queue = await readActionQueue();
    return queue.sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  remove: async (id: string): Promise<void> => {
    const queue = await readActionQueue();
    await writeActionQueue(queue.filter((i) => i.id !== id));
  },

  clearAll: async (): Promise<void> => {
    await writeActionQueue([]);
  },

  resetFailedToPending: async (id: string): Promise<void> => {
    await updateActionStatus(id, 'pending', undefined);
  },

  notifyChanged: () => notifyListeners(),

  syncPendingActions: async (): Promise<{
    syncedCount: number;
    failedCount: number;
    lastError?: string;
  }> => {
    if (isActionSyncing) return { syncedCount: 0, failedCount: 0 };
    const online = await isDeviceOnline();
    if (!online) return { syncedCount: 0, failedCount: 0 };

    const { data: sessionData } = await supabase.auth.getSession();
    const activeAuthUserId = sessionData?.session?.user?.id;
    if (!activeAuthUserId) return { syncedCount: 0, failedCount: 0 };

    const queue = await readActionQueue();
    const pending = queue
      .filter(
        (i) =>
          (i.status === 'pending' || i.status === 'failed') &&
          (!i.owner_auth_user_id || i.owner_auth_user_id === activeAuthUserId)
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    if (pending.length === 0) return { syncedCount: 0, failedCount: 0 };

    isActionSyncing = true;
    let syncedCount = 0;
    let failedCount = 0;
    let lastError: string | undefined;

    try {
      for (const item of pending) {
        try {
          await updateActionStatus(item.id, 'syncing');
          await executeQueuedAction(item);
          await offlineActionQueue.remove(item.id);
          syncedCount++;
        } catch (err: any) {
          const msg = err?.message || 'Error al sincronizar operación.';
          lastError = msg;
          if (isNetworkError(err)) {
            await updateActionStatus(item.id, 'pending', 'Esperando conexión estable');
            break;
          } else {
            failedCount++;
            await updateActionStatus(item.id, 'failed', msg);
          }
        }
      }
    } finally {
      isActionSyncing = false;
    }

    return { syncedCount, failedCount, lastError };
  },

  getTotalPendingSummary: async () => {
    const [payments, actions] = await Promise.all([
      offlineSyncService.getPendingPayments(),
      readActionQueue(),
    ]);
    const failed =
      payments.filter((p) => p.sync_status === 'failed').length +
      actions.filter((a) => a.status === 'failed').length;
    return {
      payments: payments.length,
      actions: actions.length,
      failed,
      total: payments.length + actions.length,
    };
  },

  syncAllOfflineQueues: async (): Promise<{
    syncedPayments: number;
    syncedActions: number;
    totalSynced: number;
    failedCount: number;
  }> => {
    const online = await isDeviceOnline();
    if (!online) {
      return { syncedPayments: 0, syncedActions: 0, totalSynced: 0, failedCount: 0 };
    }

    const payRes = await offlineSyncService.syncPendingPayments(true);
    const actRes = await offlineActionQueue.syncPendingActions();
    const totalSynced = payRes.syncedCount + actRes.syncedCount;

    if (totalSynced > 0) {
      queryClient.invalidateQueries();
    }
    notifyListeners();

    return {
      syncedPayments: payRes.syncedCount,
      syncedActions: actRes.syncedCount,
      totalSynced,
      failedCount: actRes.failedCount,
    };
  },
};
