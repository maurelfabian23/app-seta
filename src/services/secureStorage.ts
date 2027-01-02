// src/services/secureStorage.ts
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

/**
 * Adaptador cifrado para Supabase Auth sobre expo-secure-store (Android Keystore / iOS Keychain)
 * con fragmentación automática (chunking) para superar el límite de 2048 bytes por clave,
 * y migración transparente desde AsyncStorage para no cerrar sesiones activas en la actualización.
 */
const CHUNK_SIZE = 1800;
const CHUNK_PREFIX = '__seta_sec_chunks__:';

function sanitizeSecureKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function readChunkedSecureValue(rawKey: string): Promise<string | null> {
  const safeKey = sanitizeSecureKey(rawKey);
  const meta = await SecureStore.getItemAsync(safeKey);
  if (meta === null) return null;

  if (!meta.startsWith(CHUNK_PREFIX)) {
    return meta;
  }

  const count = parseInt(meta.slice(CHUNK_PREFIX.length), 10);
  if (!Number.isFinite(count) || count <= 0) return null;

  const chunks: string[] = [];
  for (let i = 0; i < count; i++) {
    const part = await SecureStore.getItemAsync(`${safeKey}_c${i}`);
    if (part === null) return null;
    chunks.push(part);
  }
  return chunks.join('');
}

async function writeChunkedSecureValue(rawKey: string, value: string): Promise<void> {
  const safeKey = sanitizeSecureKey(rawKey);
  await deleteChunkedSecureValue(rawKey);

  if (value.length <= CHUNK_SIZE) {
    await SecureStore.setItemAsync(safeKey, value);
    return;
  }

  const totalChunks = Math.ceil(value.length / CHUNK_SIZE);
  for (let i = 0; i < totalChunks; i++) {
    const slice = value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
    await SecureStore.setItemAsync(`${safeKey}_c${i}`, slice);
  }
  await SecureStore.setItemAsync(safeKey, `${CHUNK_PREFIX}${totalChunks}`);
}

async function deleteChunkedSecureValue(rawKey: string): Promise<void> {
  const safeKey = sanitizeSecureKey(rawKey);
  try {
    const meta = await SecureStore.getItemAsync(safeKey);
    if (meta && meta.startsWith(CHUNK_PREFIX)) {
      const count = parseInt(meta.slice(CHUNK_PREFIX.length), 10);
      if (Number.isFinite(count) && count > 0) {
        for (let i = 0; i < count; i++) {
          await SecureStore.deleteItemAsync(`${safeKey}_c${i}`);
        }
      }
    }
    await SecureStore.deleteItemAsync(safeKey);
  } catch (_) {}
}

export const secureStorage = {
  getItem: async (key: string): Promise<string | null> => {
    if (Platform.OS === 'web') return null;
    try {
      const existing = await readChunkedSecureValue(key);
      if (existing !== null) return existing;

      // Migración transparente desde AsyncStorage si había sesión previa sin cifrar
      const legacy = await AsyncStorage.getItem(key);
      if (legacy !== null) {
        await writeChunkedSecureValue(key, legacy);
        await AsyncStorage.removeItem(key);
        return legacy;
      }
      return null;
    } catch (err) {
      console.warn('[SecureStorage] Fallback de lectura:', err);
      return AsyncStorage.getItem(key);
    }
  },

  setItem: async (key: string, value: string): Promise<void> => {
    if (Platform.OS === 'web') return;
    try {
      await writeChunkedSecureValue(key, value);
      await AsyncStorage.removeItem(key);
    } catch (err) {
      console.warn('[SecureStorage] Error guardando en Keystore/Keychain:', err);
      await AsyncStorage.setItem(key, value);
    }
  },

  removeItem: async (key: string): Promise<void> => {
    if (Platform.OS === 'web') return;
    await deleteChunkedSecureValue(key);
    try {
      await AsyncStorage.removeItem(key);
    } catch (_) {}
  },
};
