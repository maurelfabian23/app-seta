// src/services/offlineSyncService.ts
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { supabase } from './supabase';
import { PaymentMethod, TaxCategory } from '../types';

const getSQLiteModule = () => {
  if (Platform.OS === 'web') return null;
  try {
    return require('expo-sqlite');
  } catch (e) {
    console.warn('expo-sqlite no disponible, usando fallback AsyncStorage:', e);
    return null;
  }
};

export interface PendingPaymentQueueItem {
  local_id: string;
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

const ASYNC_FALLBACK_KEY = '@seta_pending_payments_queue_v2';
let dbInstance: any = null;

async function getDatabase(): Promise<any | null> {
  if (Platform.OS === 'web') return null;
  const SQLite = getSQLiteModule();
  if (!SQLite) return null;

  if (!dbInstance) {
    try {
      dbInstance = await SQLite.openDatabaseAsync('seta_offline_v2.db');
      await dbInstance.execAsync(`
        CREATE TABLE IF NOT EXISTS pending_payments_queue (
          local_id TEXT PRIMARY KEY,
          taxpayer_id TEXT NOT NULL,
          obligation_id TEXT,
          catalog_item_id TEXT,
          tax_type TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'tfr',
          concept TEXT NOT NULL,
          amount REAL NOT NULL,
          reference_number TEXT NOT NULL,
          payment_method TEXT NOT NULL,
          bank_code TEXT,
          receipt_local_uri TEXT,
          receipt_mime_type TEXT,
          sync_status TEXT NOT NULL DEFAULT 'pending',
          error_message TEXT,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_pending_sync_v2 ON pending_payments_queue(sync_status);
      `);
    } catch (e) {
      console.warn('Error inicializando expo-sqlite, usando AsyncStorage:', e);
      return null;
    }
  }
  return dbInstance;
}

async function uploadReceiptStorage(
  uri: string,
  reference: string,
  mimeType?: string | null
): Promise<string | null> {
  if (!uri) return null;
  try {
    const response = await fetch(uri);
    const blob = await response.blob();
    if (blob.size > 5 * 1024 * 1024) {
      throw new Error('El comprobante supera el límite máximo permitido de 5 MB.');
    }
    const contentType = mimeType || blob.type || 'image/jpeg';
    const ext = contentType.includes('pdf') ? 'pdf' : contentType.includes('png') ? 'png' : 'jpg';
    const fileName = `receipt_${Date.now()}_${reference.replace(/[^a-zA-Z0-9]/g, '_')}.${ext}`;

    const { error } = await supabase.storage
      .from('payment_receipts')
      .upload(fileName, blob, { contentType, upsert: false });

    if (error) {
      console.warn('Error subiendo comprobante a payment_receipts:', error.message);
      return null;
    }
    const { data: publicData } = supabase.storage.from('payment_receipts').getPublicUrl(fileName);
    return publicData.publicUrl;
  } catch (err) {
    console.warn('Error procesando imagen de recibo:', err);
    return null;
  }
}

export const offlineSyncService = {
  initDatabase: async () => {
    try {
      await getDatabase();
    } catch (e) {
      console.error('Error initDatabase:', e);
    }
  },

  enqueuePayment: async (
    data: Omit<PendingPaymentQueueItem, 'local_id' | 'sync_status' | 'created_at'>
  ): Promise<EnqueueResult> => {
    const localId = `OFF-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    const createdAt = new Date().toISOString();

    const item: PendingPaymentQueueItem = {
      ...data,
      local_id: localId,
      sync_status: 'pending',
      created_at: createdAt,
    };

    const db = await getDatabase();
    if (db) {
      await db.runAsync(
        `INSERT INTO pending_payments_queue (
          local_id, taxpayer_id, obligation_id, catalog_item_id, tax_type, category,
          concept, amount, reference_number, payment_method, bank_code,
          receipt_local_uri, receipt_mime_type, sync_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          item.local_id, item.taxpayer_id, item.obligation_id || null,
          item.catalog_item_id || null, item.tax_type, item.category,
          item.concept, item.amount, item.reference_number, item.payment_method,
          item.bank_code, item.receipt_local_uri, item.receipt_mime_type || null,
          item.sync_status, item.created_at,
        ]
      );
    } else {
      const raw = await AsyncStorage.getItem(ASYNC_FALLBACK_KEY);
      const queue: PendingPaymentQueueItem[] = raw ? JSON.parse(raw) : [];
      queue.push(item);
      await AsyncStorage.setItem(ASYNC_FALLBACK_KEY, JSON.stringify(queue));
    }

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
        // Si falló por regla de negocio (ej. referencia duplicada o saldo cubierto), eliminar de la cola y reportar error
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
    const db = await getDatabase();
    if (db) {
      await db.runAsync(`DELETE FROM pending_payments_queue WHERE local_id = ?;`, [localId]);
    } else {
      const raw = await AsyncStorage.getItem(ASYNC_FALLBACK_KEY);
      if (raw) {
        const queue: PendingPaymentQueueItem[] = JSON.parse(raw);
        await AsyncStorage.setItem(
          ASYNC_FALLBACK_KEY,
          JSON.stringify(queue.filter((q) => q.local_id !== localId))
        );
      }
    }
  },

  syncPendingPayments: async (returnDetail = false): Promise<{ syncedCount: number; lastError?: string }> => {
    const net = await NetInfo.fetch();
    if (!net.isConnected) return { syncedCount: 0 };

    let itemsToSync: PendingPaymentQueueItem[] = [];
    const db = await getDatabase();
    if (db) {
      itemsToSync = (await db.getAllAsync(
        `SELECT * FROM pending_payments_queue WHERE sync_status IN ('pending', 'failed') ORDER BY created_at ASC;`
      )) || [];
    } else {
      const raw = await AsyncStorage.getItem(ASYNC_FALLBACK_KEY);
      const queue: PendingPaymentQueueItem[] = raw ? JSON.parse(raw) : [];
      itemsToSync = queue.filter((i) => i.sync_status === 'pending' || i.sync_status === 'failed');
    }

    if (itemsToSync.length === 0) return { syncedCount: 0 };

    let syncedCount = 0;
    let lastError: string | undefined;

    for (const item of itemsToSync) {
      try {
        if (db) {
          await db.runAsync(`UPDATE pending_payments_queue SET sync_status = 'syncing' WHERE local_id = ?;`, [item.local_id]);
        }

        let publicReceiptUrl: string | null = null;
        if (item.receipt_local_uri) {
          publicReceiptUrl = await uploadReceiptStorage(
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
          p_receipt_url: publicReceiptUrl,
          p_offline_reference: item.local_id,
          p_approve_insitu: false,
        });

        if (rpcError) throw rpcError;

        await offlineSyncService.removeItem(item.local_id);
        syncedCount++;
      } catch (err: any) {
        lastError = err.message || 'Error de sincronización';
        console.warn(`Error sincronizando ${item.local_id}:`, lastError);
        if (db) {
          await db.runAsync(
            `UPDATE pending_payments_queue SET sync_status = 'failed', error_message = ? WHERE local_id = ?;`,
            [lastError, item.local_id]
          );
        }
      }
    }

    return returnDetail ? { syncedCount, lastError } : { syncedCount };
  },

  getPendingPayments: async (taxpayerId?: string): Promise<PendingPaymentQueueItem[]> => {
    try {
      const db = await getDatabase();
      if (db) {
        if (taxpayerId) {
          return (await db.getAllAsync(
            `SELECT * FROM pending_payments_queue WHERE taxpayer_id = ? ORDER BY created_at DESC;`,
            [taxpayerId]
          )) || [];
        }
        return (await db.getAllAsync(`SELECT * FROM pending_payments_queue ORDER BY created_at DESC;`)) || [];
      }
      const raw = await AsyncStorage.getItem(ASYNC_FALLBACK_KEY);
      const queue: PendingPaymentQueueItem[] = raw ? JSON.parse(raw) : [];
      return taxpayerId ? queue.filter((i) => i.taxpayer_id === taxpayerId) : queue;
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
