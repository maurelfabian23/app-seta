// src/hooks/useStatusBarTop.ts
import React, { createContext, useContext } from 'react';
import { Platform, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Indica si el layout raíz ya aplicó el margen superior de la barra de estado
 * (por ejemplo, cuando se muestra el banner de sin conexión arriba del Stack).
 */
export const TopBannerInsetContext = createContext(false);

export function useRawStatusBarTop(): number {
  const insets = useSafeAreaInsets();
  if (insets.top > 0) return insets.top;
  return Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0;
}

export function useStatusBarTop(): number {
  const handledByRootBanner = useContext(TopBannerInsetContext);
  const rawTop = useRawStatusBarTop();
  return handledByRootBanner ? 0 : rawTop;
}
