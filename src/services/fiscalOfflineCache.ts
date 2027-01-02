// src/services/fiscalOfflineCache.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { UserProfile } from '../types';

const FISCAL_DIRECTORY_KEY = '@seta_fiscal_directory_v1';
const FISCAL_DIRECTORY_SYNCED_AT_KEY = '@seta_fiscal_directory_synced_at_v1';

export type CachedFiscalTaxpayer = UserProfile & {
  unpaid_obligations_count?: number;
  unpaid_obligations_total?: number;
  qr_signature_verified?: boolean;
  _fromOfflineCache?: boolean;
  _cacheSyncedAt?: string | null;
};

async function readDirectory(): Promise<CachedFiscalTaxpayer[]> {
  try {
    const raw = await AsyncStorage.getItem(FISCAL_DIRECTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CachedFiscalTaxpayer[]) : [];
  } catch {
    return [];
  }
}

async function writeDirectory(items: CachedFiscalTaxpayer[]): Promise<void> {
  try {
    await AsyncStorage.setItem(FISCAL_DIRECTORY_KEY, JSON.stringify(items.slice(0, 500)));
  } catch (err) {
    console.warn('[FiscalCache] Error guardando directorio local:', err);
  }
}

export const fiscalOfflineCache = {
  /** Precarga un directorio liviano de contribuyentes para verificación en campo sin señal */
  async refreshDirectory(): Promise<number> {
    try {
      const { data, error } = await supabase
        .from('taxpayers')
        .select(
          'id, auth_user_id, email, doc_type, doc_number, full_name, razon_social, phone_area_code, phone_number, municipio, parroquia, direccion_fiscal, role, tax_status, is_verified, ritea_completed, is_active, assigned_debt, credit_balance'
        )
        .eq('role', 'contribuyente')
        .order('updated_at', { ascending: false })
        .limit(400);

      if (error || !data) return 0;
      const formatted: CachedFiscalTaxpayer[] = (data as any[]).map((row) => ({
        ...row,
        name: row.full_name,
        assigned_debt: Number(row.assigned_debt) || 0,
        credit_balance: Number(row.credit_balance) || 0,
      }));
      await writeDirectory(formatted);
      await AsyncStorage.setItem(FISCAL_DIRECTORY_SYNCED_AT_KEY, new Date().toISOString());
      return formatted.length;
    } catch {
      return 0;
    }
  },

  /** Guarda o actualiza un contribuyente verificado en línea para futuras consultas sin red */
  async upsertTaxpayer(taxpayer: CachedFiscalTaxpayer): Promise<void> {
    if (!taxpayer?.id) return;
    const list = await readDirectory();
    const filtered = list.filter((item) => item.id !== taxpayer.id);
    filtered.unshift({ ...taxpayer, _fromOfflineCache: false });
    await writeDirectory(filtered);
  },

  /** Busca un contribuyente por ID, auth_user_id, RIF/cédula completa o número de documento */
  async findLocal(identifier: string): Promise<CachedFiscalTaxpayer | null> {
    const clean = identifier.trim().toUpperCase();
    const digitsOnly = clean.replace(/[^0-9]/g, '');
    if (!clean) return null;

    const list = await readDirectory();
    const match = list.find((item) => {
      if (item.id.toUpperCase() === clean) return true;
      if (item.auth_user_id && item.auth_user_id.toUpperCase() === clean) return true;
      const fullDoc = `${item.doc_type}-${item.doc_number}`.toUpperCase();
      if (fullDoc === clean || fullDoc.replace('-', '') === clean.replace('-', '')) return true;
      if (digitsOnly && item.doc_number === digitsOnly) return true;
      return false;
    });

    if (!match) return null;
    const syncedAt = await fiscalOfflineCache.getLastSyncAt();
    return { ...match, _fromOfflineCache: true, _cacheSyncedAt: syncedAt };
  },

  async getLastSyncAt(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(FISCAL_DIRECTORY_SYNCED_AT_KEY);
    } catch {
      return null;
    }
  },

  async getCount(): Promise<number> {
    const list = await readDirectory();
    return list.length;
  },

  /** Elimina el directorio PII local al cerrar sesión (previene fuga en dispositivos compartidos) */
  async clearDirectory(): Promise<void> {
    try {
      await AsyncStorage.multiRemove([FISCAL_DIRECTORY_KEY, FISCAL_DIRECTORY_SYNCED_AT_KEY]);
    } catch (_) {}
  },
};
