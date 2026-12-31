// src/utils/alert.ts
import { Alert, Platform } from 'react-native';

export interface AlertButton {
  text?: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
}

/**
 * Muestra alertas compatibles tanto en Web (donde Alert.alert de react-native-web es vacía)
 * como en dispositivos móviles (Android / iOS).
 */
export function showAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[]
) {
  if (Platform.OS === 'web') {
    const fullMessage = message ? `${title}\n\n${message}` : title;

    if (buttons && buttons.length > 1) {
      const confirmBtn = buttons.find((b) => b.style !== 'cancel') || buttons[0];
      const cancelBtn = buttons.find((b) => b.style === 'cancel');
      const ok = typeof window !== 'undefined' ? window.confirm(fullMessage) : true;
      if (ok) {
        confirmBtn?.onPress?.();
      } else {
        cancelBtn?.onPress?.();
      }
    } else {
      if (typeof window !== 'undefined') {
        window.alert(fullMessage);
      }
      if (buttons && buttons[0]?.onPress) {
        buttons[0].onPress();
      }
    }
  } else {
    Alert.alert(title, message, buttons);
  }
}

