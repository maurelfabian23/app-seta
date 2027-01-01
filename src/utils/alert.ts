// src/utils/alert.ts
import { Alert, Platform } from 'react-native';

export interface AlertButton {
  text?: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
}

export interface AlertRequest {
  id: number;
  title: string;
  message?: string;
  buttons?: AlertButton[];
}

type AlertListener = (req: AlertRequest) => void;

let alertCounter = 0;
let activeListener: AlertListener | null = null;

export function registerAlertListener(listener: AlertListener | null) {
  activeListener = listener;
}

/**
 * Muestra alertas institucionales compatibles en Android, iOS y Web.
 * Usa AppAlertModal cuando está montado en el layout raíz y mantiene
 * fallback nativo/navegador si se invoca antes del montaje.
 */
export function showAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[]
) {
  if (activeListener) {
    activeListener({
      id: ++alertCounter,
      title,
      message,
      buttons,
    });
    return;
  }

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
