// src/services/offlineSyncService.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { supabase } from './supabase';
import { PaymentMethod, TaxCategory } from '../types';
import { uploadPrivateStorageFile } from '../utils/storageHelper';

export interface PendingPaymentQueueItem {
  local_id: string;
  owner_auth_user_id?: string | null;
  taxpayer_id: string;
  obligation_id?: string | null;
  catalog_item_id?: string | null;
  tax_type: string;
  category: TaxCategory;
  concept: string;
  amount: number;
  reference_number: string;
  payment_method: PaymentMethod;
  bank_code: string;
  receipt_local_uri: string | null;
  receipt_mime_type?: string | null;
  sync_status: 'pending' | 'syncing' | 'failed';
  error_message?: string;
  created_at: string;
}

export interface EnqueueResult {
  localId: string;
  syncedOnline: boolean;
  message: string;
  receiptSerial?: string;
}

const OFFLINE_QUEUE_KEY = '@seta_pending_payments_queue_v2';
let isSyncing = false;
const paymentQueueListeners = new Set<() => void>();

function notifyPaymentQueueListeners() {
  paymentQueueListeners.forEach((fn) => {
    try {
      fn();
    } catch (_) {}
  });
}

export function subscribePaymentQueue(listener: () => void): () => void {
  paymentQueueListeners.add(listener);
  return () => {
    paymentQueueListeners.delete(listener);
  };
}

async function readQueue(): Promise<PendingPaymentQueueItem[]> {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingPaymentQueueItem[]) : [];
  } catch (err) {
    console.warn('Error leyendo cola offline en AsyncStorage:', err);
    return [];
  }
}

async function writeQueue(queue: PendingPaymentQueueItem[]): Promise<void> {
  try {
    await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch (err) {
    console.warn('Error guardando cola offline en AsyncStorage:', err);
  }
  notifyPaymentQueueListeners();
}

async function updateItemStatus(
  localId: string,
  sync_status: PendingPaymentQueueItem['sync_status'],
  error_message?: string
): Promise<void> {
  const queue = await readQueue();
  const updated = queue.map((item) =>
    item.local_id === localId
      ? { ...item, sync_status, error_message }
      : item
  );
  await writeQueue(updated);
}

async function uploadReceiptStorage(
  uri: string,
  reference: string,
  mimeType?: string | null
): Promise<string | null> {
  if (!uri) return null;
  return uploadPrivateStorageFile({
    bucket: 'payment_receipts',
    localUri: uri,
    filePrefix: `receipt_${reference}`,
    mimeType,
    upsert: false,
  });
}

export const offlineSyncService = {
  initDatabase: async () => {
    try {
      await readQueue();
    } catch (e) {
      console.warn('Error inicializando cola offline:', e);
    }
  },

  enqueuePayment: async (
    data: Omit<PendingPaymentQueueItem, 'local_id' | 'sync_status' | 'created_at' | 'owner_auth_user_id'>
  ): Promise<EnqueueResult> => {
    const localId = `OFF-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    const createdAt = new Date().toISOString();
    let ownerAuthUserId: string | null = null;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      ownerAuthUserId = sessionData?.session?.user?.id || null;
    } catch (_) {}

    const item: PendingPaymentQueueItem = {
      ...data,
      owner_auth_user_id: ownerAuthUserId,
      local_id: localId,
      sync_status: 'pending',
      created_at: createdAt,
    };

    const queue = await readQueue();
    queue.push(item);
    await writeQueue(queue);

    const net = await NetInfo.fetch();
    if (net.isConnected && net.isInternetReachable !== false) {
      const res = await offlineSyncService.syncPendingPayments(true);
      if (res.syncedCount > 0) {
        return {
          localId,
          syncedOnline: true,
          message: `Comprobante y pago enviados exitosamente al SETA (Ref: ${item.reference_number}). Queda pendiente de conciliación.`,
        };
      }
      if (res.lastError) {
        await offlineSyncService.removeItem(localId);
        throw new Error(res.lastError);
      }
    }

    return {
      localId,
      syncedOnline: false,
      message: `Sin conexión. El pago fue guardado en tu dispositivo (${localId}) y se sincronizará automáticamente al reconectarte.`,
    };
  },

  removeItem: async (localId: string) => {
    const queue = await readQueue();
    await writeQueue(queue.filter((q) => q.local_id !== localId));
  },

  clearAll: async () => {
    await writeQueue([]);
  },

  syncPendingPayments: async (returnDetail = false): Promise<{ syncedCount: number; lastError?: string }> => {
    if (isSyncing) return { syncedCount: 0 };

    const net = await NetInfo.fetch();
    if (!net.isConnected) return { syncedCount: 0 };

    const { data: sessionData } = await supabase.auth.getSession();
    const activeAuthUserId = sessionData?.session?.user?.id;
    if (!activeAuthUserId) return { syncedCount: 0 };

    const queue = await readQueue();
    const itemsToSync = queue
      .filter(
        (i) =>
          (i.sync_status === 'pending' || i.sync_status === 'failed') &&
          (!i.owner_auth_user_id || i.owner_auth_user_id === activeAuthUserId)
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    if (itemsToSync.length === 0) return { syncedCount: 0 };

    isSyncing = true;
    let syncedCount = 0;
    let lastError: string | undefined;

    try {
      for (const item of itemsToSync) {
        try {
          await updateItemStatus(item.local_id, 'syncing');

          let storedReceiptRef: string | null = null;
          if (item.receipt_local_uri) {
            storedReceiptRef = await uploadReceiptStorage(
              item.receipt_local_uri,
              item.reference_number,
              item.receipt_mime_type
            );
          }

          const { error: rpcError } = await supabase.rpc('registrar_pago_completo', {
            p_taxpayer_id: item.taxpayer_id,
            p_obligation_id: item.obligation_id || null,
            p_catalog_item_id: item.catalog_item_id || null,
            p_tax_type: item.tax_type,
            p_category: item.category || 'tfr',
            p_concept: item.concept,
            p_amount: item.amount,
            p_payment_method: item.payment_method,
            p_bank_code: item.bank_code,
            p_reference_number: item.reference_number,
            p_payment_date: item.created_at.split('T')[0],
            p_receipt_url: storedReceiptRef,
            p_offline_reference: item.local_id,
            p_approve_insitu: false,
          });

          if (rpcError) throw rpcError;

          await offlineSyncService.removeItem(item.local_id);
          syncedCount++;
        } catch (err: any) {
          lastError = err.message || 'Error de sincronización';
          console.warn(`Error sincronizando ${item.local_id}:`, lastError);
          await updateItemStatus(item.local_id, 'failed', lastError);
        }
      }
    } finally {
      isSyncing = false;
    }

    return returnDetail ? { syncedCount, lastError } : { syncedCount };
  },

  getPendingPayments: async (taxpayerId?: string): Promise<PendingPaymentQueueItem[]> => {
    try {
      const queue = await readQueue();
      const filtered = taxpayerId ? queue.filter((i) => i.taxpayer_id === taxpayerId) : queue;
      return filtered.sort((a, b) => b.created_at.localeCompare(a.created_at));
    } catch {
      return [];
    }
  },

  initOfflineSyncListener: (onSynced?: (count: number) => void) => {
    return NetInfo.addEventListener(async (state) => {
      if (state.isConnected && state.isInternetReachable !== false) {
        try {
          const { syncedCount } = await offlineSyncService.syncPendingPayments();
          if (syncedCount > 0 && onSynced) onSynced(syncedCount);
        } catch (e) {
          console.warn('Error en sync listener:', e);
        }
      }
    });
  },
};
