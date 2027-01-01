// src/services/taxService.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { FormulaVariable, TaxCatalogHistoryEntry, TaxCatalogItem, TaxSettings } from '../types';
import { evaluateFormula } from '../utils/formulaEngine';

const TAX_SETTINGS_CACHE_KEY = '@seta_tax_settings_cache_v2';
const TAX_CATALOG_CACHE_KEY = '@seta_tax_catalog_cache_v2';

export interface TaxCalculationResult {
  calculationType: 'fixed' | 'percentage' | 'formula';
  inputQuantityOrBase: number;
  rateValue: number;
  unitName: string;
  bcvRate: number;
  subtotalInUnits: number;
  totalInBs: number;
  formulaDescription: string;
}

export function calculateTaxAmountBs(
  item: TaxCatalogItem,
  quantityOrBaseAmount: number,
  bcvRate: number,
  formulaValues?: Record<string, number>
): TaxCalculationResult {
  const safeQuantityOrBase = isNaN(quantityOrBaseAmount) || quantityOrBaseAmount < 0 ? 0 : quantityOrBaseAmount;
  const safeBcvRate = isNaN(bcvRate) || bcvRate <= 0 ? 1 : bcvRate;
  const safeRateValue = Number(item.rate_value) || 0;

  if (item.calculation_type === 'formula' && item.formula_expression) {
    try {
      const varsMap: Record<string, number> = { bcv: safeBcvRate };
      (item.formula_variables || []).forEach((v) => {
        varsMap[v.key] = formulaValues && v.key in formulaValues ? Number(formulaValues[v.key]) || 0 : Number(v.default_value) || 0;
      });
      const totalInBs = Math.max(0, evaluateFormula(item.formula_expression, varsMap));
      const detail = Object.entries(varsMap)
        .filter(([k]) => (item.formula_expression || '').includes(k))
        .map(([k, v]) => `${k}=${v}`)
        .join(', ');
      return {
        calculationType: 'formula',
        inputQuantityOrBase: safeQuantityOrBase,
        rateValue: safeRateValue,
        unitName: item.unit_name || 'Bs.',
        bcvRate: safeBcvRate,
        subtotalInUnits: totalInBs,
        totalInBs,
        formulaDescription: `${item.formula_expression} [${detail}]`,
      };
    } catch {
      return {
        calculationType: 'formula',
        inputQuantityOrBase: 0,
        rateValue: safeRateValue,
        unitName: item.unit_name || 'Bs.',
        bcvRate: safeBcvRate,
        subtotalInUnits: 0,
        totalInBs: 0,
        formulaDescription: item.formula_expression,
      };
    }
  }

  if (item.calculation_type === 'fixed') {
    const subtotalInUnits = safeQuantityOrBase * safeRateValue;
    const totalInBs = Number((subtotalInUnits * safeBcvRate).toFixed(2));
    return {
      calculationType: 'fixed',
      inputQuantityOrBase: safeQuantityOrBase,
      rateValue: safeRateValue,
      unitName: item.unit_name,
      bcvRate: safeBcvRate,
      subtotalInUnits: Number(subtotalInUnits.toFixed(4)),
      totalInBs,
      formulaDescription: `${safeQuantityOrBase} × ${safeRateValue} ${item.unit_name || 'TCMMV'} × Bs. ${safeBcvRate.toFixed(2)}`,
    };
  }

  const totalInBs = Number((safeQuantityOrBase * safeRateValue).toFixed(2));
  const percentageHuman = (safeRateValue * 100).toFixed(2);
  return {
    calculationType: 'percentage',
    inputQuantityOrBase: safeQuantityOrBase,
    rateValue: safeRateValue,
    unitName: '%',
    bcvRate: safeBcvRate,
    subtotalInUnits: safeQuantityOrBase,
    totalInBs,
    formulaDescription: `Bs. ${safeQuantityOrBase.toLocaleString('es-VE', { minimumFractionDigits: 2 })} × ${percentageHuman}%`,
  };
}

export const taxService = {
  getTaxSettings: async (): Promise<TaxSettings> => {
    try {
      const { data, error } = await supabase
        .from('tax_settings')
        .select('*')
        .eq('id', 'current')
        .single();

      if (!error && data) {
        const formatted: TaxSettings = {
          ...data,
          bcv_rate: Number(data.bcv_rate),
          late_fee_percent: Number(data.late_fee_percent || 0.05),
        };
        await AsyncStorage.setItem(TAX_SETTINGS_CACHE_KEY, JSON.stringify(formatted));
        return formatted;
      }
    } catch (e) {
      console.warn('Usando caché local de tax_settings:', e);
    }

    try {
      const cached = await AsyncStorage.getItem(TAX_SETTINGS_CACHE_KEY);
      if (cached) return JSON.parse(cached);
    } catch (_) {}

    return { id: 'current', bcv_rate: 45.5, currency_name: 'TCMMV / BCV', late_fee_percent: 0.05 };
  },

  updateBcvRate: async (newRate: number, adminId?: string): Promise<TaxSettings & { _queuedOffline?: boolean }> => {
    const { isDeviceOnline, isNetworkError, offlineActionQueue } = await import('./offlineActionQueue');
    const queueIt = async () => {
      const current = await taxService.getTaxSettings();
      const optimistic: TaxSettings = {
        ...current,
        bcv_rate: newRate,
        updated_at: new Date().toISOString(),
      };
      await AsyncStorage.setItem(TAX_SETTINGS_CACHE_KEY, JSON.stringify(optimistic));
      await offlineActionQueue.enqueue(
        'update_bcv_rate',
        `Actualizar tasa BCV a Bs. ${newRate.toFixed(4)}`,
        { newRate, adminId: adminId || null }
      );
      return { ...optimistic, _queuedOffline: true };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { data, error } = await supabase
        .from('tax_settings')
        .update({
          bcv_rate: newRate,
          updated_at: new Date().toISOString(),
          updated_by: adminId || null,
        })
        .eq('id', 'current')
        .select()
        .single();

      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw error;
      }
      const formatted: TaxSettings = { ...data, bcv_rate: Number(data.bcv_rate) };
      await AsyncStorage.setItem(TAX_SETTINGS_CACHE_KEY, JSON.stringify(formatted));
      return formatted;
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  getCatalog: async (onlyActive = true, category?: string): Promise<TaxCatalogItem[]> => {
    try {
      let query = supabase.from('tax_catalog').select('*').order('category', { ascending: true }).order('name', { ascending: true });
      if (onlyActive) query = query.eq('is_active', true);
      if (category && category !== 'all') query = query.eq('category', category);

      const { data, error } = await query;
      if (!error && data) {
        const formatted: TaxCatalogItem[] = data.map((item: any) => ({
          ...item,
          rate_value: Number(item.rate_value),
          formula_variables: Array.isArray(item.formula_variables) ? item.formula_variables : [],
        }));
        if (!category || category === 'all') {
          await AsyncStorage.setItem(TAX_CATALOG_CACHE_KEY, JSON.stringify(formatted));
        }
        return formatted;
      }
    } catch (e) {
      console.warn('Usando caché local del catálogo:', e);
    }

    try {
      const cached = await AsyncStorage.getItem(TAX_CATALOG_CACHE_KEY);
      if (cached) {
        const list: TaxCatalogItem[] = JSON.parse(cached);
        return list.filter((it) => (!onlyActive || it.is_active) && (!category || category === 'all' || it.category === category));
      }
    } catch (_) {}

    return [];
  },

  createCatalogItem: async (item: {
    code: string;
    name: string;
    category: TaxCatalogItem['category'];
    calculation_type: TaxCatalogItem['calculation_type'];
    rate_value: number;
    unit_name: string;
    formula_expression?: string | null;
    formula_variables?: FormulaVariable[];
    description?: string | null;
    is_active?: boolean;
  }): Promise<TaxCatalogItem & { _queuedOffline?: boolean }> => {
    const { isDeviceOnline, isNetworkError, offlineActionQueue } = await import('./offlineActionQueue');
    const queueIt = async () => {
      const tempItem: TaxCatalogItem = {
        id: `local-${Date.now()}`,
        code: item.code,
        name: item.name,
        category: item.category,
        calculation_type: item.calculation_type,
        rate_value: item.rate_value,
        unit_name: item.unit_name,
        formula_expression: item.formula_expression || null,
        formula_variables: item.formula_variables || [],
        description: item.description || null,
        is_active: item.is_active ?? true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      try {
        const raw = await AsyncStorage.getItem(TAX_CATALOG_CACHE_KEY);
        const list: TaxCatalogItem[] = raw ? JSON.parse(raw) : [];
        list.push(tempItem);
        await AsyncStorage.setItem(TAX_CATALOG_CACHE_KEY, JSON.stringify(list));
      } catch (_) {}
      await offlineActionQueue.enqueue(
        'create_catalog_item',
        `Crear concepto tributario: ${item.name.slice(0, 42)}`,
        { item }
      );
      return { ...tempItem, _queuedOffline: true };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { data, error } = await supabase
        .from('tax_catalog')
        .insert([{
          ...item,
          is_active: item.is_active ?? true,
          formula_variables: item.formula_variables || [],
        }])
        .select()
        .single();

      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw error;
      }
      return {
        ...data,
        rate_value: Number(data.rate_value),
        formula_variables: Array.isArray(data.formula_variables) ? data.formula_variables : [],
      };
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  updateCatalogItem: async (
    id: string,
    updates: Partial<Omit<TaxCatalogItem, 'id' | 'created_at'>>
  ): Promise<TaxCatalogItem & { _queuedOffline?: boolean }> => {
    const { isDeviceOnline, isNetworkError, offlineActionQueue } = await import('./offlineActionQueue');
    const queueIt = async () => {
      let updatedLocal: TaxCatalogItem | null = null;
      try {
        const raw = await AsyncStorage.getItem(TAX_CATALOG_CACHE_KEY);
        const list: TaxCatalogItem[] = raw ? JSON.parse(raw) : [];
        const next = list.map((it) => {
          if (it.id === id) {
            updatedLocal = { ...it, ...updates, updated_at: new Date().toISOString() };
            return updatedLocal;
          }
          return it;
        });
        await AsyncStorage.setItem(TAX_CATALOG_CACHE_KEY, JSON.stringify(next));
      } catch (_) {}
      await offlineActionQueue.enqueue(
        'update_catalog_item',
        `Actualizar concepto: ${(updates.name || id).slice(0, 42)}`,
        { id, updates }
      );
      return {
        ...(updatedLocal || ({ id, ...updates } as TaxCatalogItem)),
        _queuedOffline: true,
      };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { data, error } = await supabase
        .from('tax_catalog')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single();

      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw error;
      }
      return {
        ...data,
        rate_value: Number(data.rate_value),
        formula_variables: Array.isArray(data.formula_variables) ? data.formula_variables : [],
      };
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  getCatalogHistory: async (catalogId: string): Promise<TaxCatalogHistoryEntry[]> => {
    const { data, error } = await supabase
      .from('tax_catalog_history')
      .select('*')
      .eq('catalog_id', catalogId)
      .order('changed_at', { ascending: false })
      .limit(30);

    if (error) throw error;
    return (data || []) as TaxCatalogHistoryEntry[];
  },
};
