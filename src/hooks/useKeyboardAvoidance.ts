// src/hooks/useKeyboardAvoidance.ts
import { useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, Platform, ViewStyle } from 'react-native';

/**
 * Evita que el teclado cubra los formularios en iOS, Android (Expo Go / edge-to-edge) y Modals.
 * - En iOS delega a KeyboardAvoidingView (behavior="padding").
 * - En Android mide la altura real del teclado y aplica paddingBottom cuando el sistema
 *   no redimensiona la ventana (edge-to-edge en Expo Go SDK 53+ y dentro de <Modal>).
 */
export function useKeyboardAvoidance(isModal = false): {
  behavior: 'padding' | undefined;
  enabled: boolean;
  style: ViewStyle | undefined;
} {
  const [androidPadding, setAndroidPadding] = useState(0);
  const baseWindowHeightRef = useRef(Dimensions.get('window').height);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const showSub = Keyboard.addListener('keyboardDidShow', (event) => {
      const kbHeight = event.endCoordinates?.height || 0;
      if (kbHeight <= 0) return;

      if (isModal) {
        setAndroidPadding(kbHeight);
        return;
      }

      const currentWindowHeight = Dimensions.get('window').height;
      const windowAlreadyShrank = baseWindowHeightRef.current - currentWindowHeight > kbHeight * 0.4;
      setAndroidPadding(windowAlreadyShrank ? 0 : kbHeight);
    });

    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      baseWindowHeightRef.current = Dimensions.get('window').height;
      setAndroidPadding(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [isModal]);

  if (Platform.OS === 'ios') {
    return {
      behavior: 'padding',
      enabled: true,
      style: undefined,
    };
  }

  if (Platform.OS === 'android') {
    return {
      behavior: undefined,
      enabled: false,
      style: androidPadding > 0 ? { paddingBottom: androidPadding } : undefined,
    };
  }

  return {
    behavior: undefined,
    enabled: false,
    style: undefined,
  };
}
