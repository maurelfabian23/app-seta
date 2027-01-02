// src/components/SignedStorageImage.tsx
import React, { useEffect, useState } from 'react';
import { View, Image, Text, ActivityIndicator, ImageProps } from 'react-native';
import { resolveSignedStorageUrl, SetaStorageBucket } from '@/src/utils/storageHelper';

interface SignedStorageImageProps extends Omit<ImageProps, 'source'> {
  bucket: SetaStorageBucket;
  pathOrUrl: string | null | undefined;
  alt: string;
  accessibilityLabel: string;
  className?: string;
}

/**
 * Renderiza imágenes almacenadas en buckets privados de Supabase Storage
 * resolviendo automáticamente URLs firmadas de corta duración.
 */
export const SignedStorageImage: React.FC<SignedStorageImageProps> = ({
  bucket,
  pathOrUrl,
  alt,
  accessibilityLabel,
  className,
  resizeMode = 'contain',
  ...rest
}) => {
  const [resolvedUri, setResolvedUri] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);

    resolveSignedStorageUrl(bucket, pathOrUrl)
      .then((url) => {
        if (!active) return;
        setResolvedUri(url);
        setFailed(!url);
      })
      .catch(() => {
        if (!active) return;
        setResolvedUri(null);
        setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [bucket, pathOrUrl]);

  if (loading) {
    return (
      <View className={`${className || 'w-full h-40 rounded-xl'} items-center justify-center bg-slate-100 dark:bg-slate-950`}>
        <ActivityIndicator size="small" color="#f59e0b" />
      </View>
    );
  }

  if (failed || !resolvedUri) {
    return (
      <View className={`${className || 'w-full h-40 rounded-xl'} items-center justify-center bg-slate-100 dark:bg-slate-950 px-4`}>
        <Text className="text-slate-600 dark:text-slate-400 text-xs text-center">
          No se pudo cargar el documento protegido.
        </Text>
      </View>
    );
  }

  return (
    <Image
      source={{ uri: resolvedUri }}
      alt={alt}
      accessibilityLabel={accessibilityLabel}
      className={className}
      resizeMode={resizeMode}
      onError={() => setFailed(true)}
      {...rest}
    />
  );
};
