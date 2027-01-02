// src/utils/storageHelper.ts
import { supabase } from '@/src/services/supabase';
import { ALLOWED_MIME_TYPES, MAX_RECEIPT_BYTES } from './validationSchemas';

export type SetaStorageBucket = 'kyc_documents' | 'payment_receipts';

const SIGNED_URL_TTL_SECONDS = 300; // 5 minutos
const CACHE_TTL_MS = 240_000; // 4 minutos

interface CachedSignedEntry {
  url: string;
  expiresAt: number;
}

const signedUrlCache = new Map<string, CachedSignedEntry>();

/**
 * Determina si una URI corresponde a un archivo local todavía no subido al servidor.
 */
export function isLocalFileUri(uri?: string | null): boolean {
  if (!uri) return false;
  return (
    uri.startsWith('file://') ||
    uri.startsWith('content://') ||
    uri.startsWith('blob:') ||
    uri.startsWith('data:') ||
    uri.startsWith('ph://')
  );
}

/**
 * Extrae el path interno dentro del bucket tanto de valores nuevos (`uid/file.jpg` o `bucket:uid/file.jpg`)
 * como de URLs públicas heredadas (`/storage/v1/object/public/<bucket>/<path>`).
 */
export function extractStorageObjectPath(
  bucket: SetaStorageBucket,
  rawPathOrUrl?: string | null
): string | null {
  if (!rawPathOrUrl) return null;
  const trimmed = rawPathOrUrl.trim();
  if (!trimmed || isLocalFileUri(trimmed)) return null;

  const prefix = `${bucket}:`;
  if (trimmed.startsWith(prefix)) {
    return trimmed.slice(prefix.length).replace(/^\/+/, '');
  }

  const publicMarker = `/storage/v1/object/public/${bucket}/`;
  const publicIdx = trimmed.indexOf(publicMarker);
  if (publicIdx !== -1) {
    return decodeURIComponent(trimmed.slice(publicIdx + publicMarker.length).split('?')[0]);
  }

  const signMarker = `/storage/v1/object/sign/${bucket}/`;
  const signIdx = trimmed.indexOf(signMarker);
  if (signIdx !== -1) {
    return decodeURIComponent(trimmed.slice(signIdx + signMarker.length).split('?')[0]);
  }

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return null;
  }

  return trimmed.replace(/^\/+/, '');
}

/**
 * Resuelve una URL firmada temporal para acceder de forma segura a un bucket privado.
 * Conserva compatibilidad con archivos locales previos a sincronizar y URLs heredadas.
 */
export async function resolveSignedStorageUrl(
  bucket: SetaStorageBucket,
  rawPathOrUrl?: string | null
): Promise<string | null> {
  if (!rawPathOrUrl) return null;
  if (isLocalFileUri(rawPathOrUrl)) return rawPathOrUrl;

  const objectPath = extractStorageObjectPath(bucket, rawPathOrUrl);
  if (!objectPath) {
    // Si fuera una URL externa que no corresponde al bucket, no intentar firmar
    return rawPathOrUrl.startsWith('https://') ? rawPathOrUrl : null;
  }

  const cacheKey = `${bucket}/${objectPath}`;
  const cached = signedUrlCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.url;
  }

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(objectPath, SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    console.warn(`[Storage] No se pudo generar URL firmada para ${cacheKey}:`, error?.message);
    return null;
  }

  signedUrlCache.set(cacheKey, {
    url: data.signedUrl,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return data.signedUrl;
}

export function clearSignedStorageCache() {
  signedUrlCache.clear();
}

/**
 * Sube un archivo a un bucket privado bajo la carpeta aislada del usuario (`${authUserId}/...`),
 * validando tamaño real (<= 5 MB) y tipo MIME real del Blob antes de enviarlo.
 * Retorna la referencia interna `bucket:path` para persistir en base de datos.
 */
export async function uploadPrivateStorageFile(params: {
  bucket: SetaStorageBucket;
  localUri: string;
  filePrefix: string;
  mimeType?: string | null;
  upsert?: boolean;
}): Promise<string> {
  const { data: userData, error: userErr } = await supabase.auth.getUser();
  const authUserId = userData?.user?.id;
  if (userErr || !authUserId) {
    throw new Error('Debes mantener una sesión activa para subir documentos.');
  }

  const response = await fetch(params.localUri);
  const blob = await response.blob();

  if (blob.size > MAX_RECEIPT_BYTES) {
    throw new Error('El archivo supera el límite máximo permitido de 5 MB.');
  }

  const resolvedMime = (params.mimeType || blob.type || 'image/jpeg').toLowerCase();
  const normalizedMime = resolvedMime === 'image/jpg' ? 'image/jpeg' : resolvedMime;
  if (!ALLOWED_MIME_TYPES.includes(normalizedMime)) {
    throw new Error(`Formato de archivo no permitido (${normalizedMime}). Solo JPG, PNG, WEBP o PDF.`);
  }

  const ext =
    normalizedMime.includes('pdf')
      ? 'pdf'
      : normalizedMime.includes('png')
      ? 'png'
      : normalizedMime.includes('webp')
      ? 'webp'
      : 'jpg';

  const safePrefix = params.filePrefix.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  const objectPath = `${authUserId}/${safePrefix}_${Date.now()}.${ext}`;

  const { error } = await supabase.storage
    .from(params.bucket)
    .upload(objectPath, blob, {
      contentType: normalizedMime,
      upsert: Boolean(params.upsert),
    });

  if (error) {
    throw error;
  }

  return `${params.bucket}:${objectPath}`;
}
