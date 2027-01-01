// src/lib/queryClient.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient } from '@tanstack/react-query';

const QUERY_CACHE_KEY = '@seta_rq_cache_v2';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: 'offlineFirst',
      staleTime: 1000 * 60 * 2, // 2 minutos fresco
      gcTime: 1000 * 60 * 60 * 72, // 72 horas en caché
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      networkMode: 'offlineFirst',
      retry: 0,
    },
  },
});

export async function hydrateQueryCache() {
  try {
    const raw = await AsyncStorage.getItem(QUERY_CACHE_KEY);
    if (!raw) return;
    const entries: Array<{ key: readonly unknown[]; data: unknown; ts: number }> = JSON.parse(raw);
    const maxAge = 1000 * 60 * 60 * 72;
    const now = Date.now();
    entries.forEach((entry) => {
      if (now - entry.ts < maxAge && entry.key && entry.data !== undefined) {
        queryClient.setQueryData(entry.key, entry.data);
      }
    });
  } catch (err) {
    console.warn('[QueryCache] Error hidratando caché:', err);
  }
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;

export function schedulePersistQueryCache(delayMs = 400) {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistQueryCache();
  }, delayMs);
}

export async function persistQueryCache() {
  try {
    const cache = queryClient.getQueryCache().getAll();
    const now = Date.now();
    const serialized = cache
      .filter((q) => q.state.status === 'success' && q.state.data !== undefined)
      .slice(0, 150)
      .map((q) => ({ key: q.queryKey, data: q.state.data, ts: now }));
    await AsyncStorage.setItem(QUERY_CACHE_KEY, JSON.stringify(serialized));
  } catch (err) {
    console.warn('[QueryCache] Error guardando caché:', err);
  }
}

export async function clearQueryCache() {
  queryClient.clear();
  try {
    await AsyncStorage.removeItem(QUERY_CACHE_KEY);
  } catch (_) {}
}
