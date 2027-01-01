// src/components/AppAlertModal.tsx
import React, { useEffect, useState } from 'react';
import { Modal, View, Text, Pressable } from 'react-native';
import { SetaIcon, SetaIconName } from './SetaIcon';
import { AlertButton, AlertRequest, registerAlertListener } from '@/src/utils/alert';

type AlertTone = 'danger' | 'success' | 'warning' | 'info';

function resolveAlertVisuals(req: AlertRequest): {
  tone: AlertTone;
  icon: SetaIconName;
  iconColor: string;
  barClass: string;
  badgeClass: string;
  primaryBtnClass: string;
} {
  const haystack = `${req.title} ${req.message || ''}`.toLowerCase();
  const hasDestructive = Boolean(req.buttons?.some((b) => b.style === 'destructive'));

  if (
    hasDestructive ||
    haystack.includes('error') ||
    haystack.includes('rechaz') ||
    haystack.includes('fall') ||
    haystack.includes('inválid') ||
    haystack.includes('incorrect') ||
    haystack.includes('desactivad')
  ) {
    return {
      tone: 'danger',
      icon: 'alert',
      iconColor: '#f87171',
      barClass: 'bg-red-700',
      badgeClass: 'bg-red-500/15 border-red-500/35',
      primaryBtnClass: 'bg-red-700 border-red-600',
    };
  }

  if (
    haystack.includes('sin conexión') ||
    haystack.includes('cola sin conexión') ||
    haystack.includes('offline')
  ) {
    return {
      tone: 'warning',
      icon: 'wifi-off',
      iconColor: '#fbbf24',
      barClass: 'bg-amber-500',
      badgeClass: 'bg-amber-500/15 border-amber-500/35',
      primaryBtnClass: 'bg-amber-600 border-amber-500',
    };
  }

  if (
    haystack.includes('completad') ||
    haystack.includes('exitos') ||
    haystack.includes('aprobad') ||
    haystack.includes('sincronización completada') ||
    haystack.includes('registrad') ||
    haystack.includes('actualizad') ||
    haystack.includes('cread') ||
    haystack.includes('enviad') ||
    haystack.includes('guardad')
  ) {
    return {
      tone: 'success',
      icon: 'check',
      iconColor: '#34d399',
      barClass: 'bg-emerald-600',
      badgeClass: 'bg-emerald-500/15 border-emerald-500/35',
      primaryBtnClass: 'bg-emerald-600 border-emerald-500',
    };
  }

  if (
    haystack.includes('validación') ||
    haystack.includes('requerid') ||
    haystack.includes('atención') ||
    haystack.includes('advertencia') ||
    haystack.includes('pendiente') ||
    haystack.includes('confirmar')
  ) {
    return {
      tone: 'warning',
      icon: 'alert',
      iconColor: '#fbbf24',
      barClass: 'bg-amber-500',
      badgeClass: 'bg-amber-500/15 border-amber-500/35',
      primaryBtnClass: 'bg-amber-600 border-amber-500',
    };
  }

  return {
    tone: 'info',
    icon: 'bell',
    iconColor: '#38bdf8',
    barClass: 'bg-sky-500',
    badgeClass: 'bg-sky-500/15 border-sky-500/35',
    primaryBtnClass: 'bg-amber-600 border-amber-500',
  };
}

export const AppAlertModal: React.FC = () => {
  const [queue, setQueue] = useState<AlertRequest[]>([]);

  useEffect(() => {
    registerAlertListener((req) => {
      setQueue((prev) => [...prev, req]);
    });
    return () => registerAlertListener(null);
  }, []);

  const current = queue[0] ?? null;

  const dismissWithAction = (callback?: () => void) => {
    setQueue((prev) => prev.slice(1));
    if (callback) {
      setTimeout(() => {
        callback();
      }, 0);
    }
  };

  if (!current) return null;

  const visuals = resolveAlertVisuals(current);
  const resolvedButtons: AlertButton[] =
    current.buttons && current.buttons.length > 0
      ? current.buttons
      : [{ text: 'Aceptar', style: 'default' }];

  const cancelButton = resolvedButtons.find((b) => b.style === 'cancel');
  const isTwoButtons = resolvedButtons.length === 2;

  const handleHardwareClose = () => {
    if (cancelButton) {
      dismissWithAction(cancelButton.onPress);
    } else if (resolvedButtons.length === 1) {
      dismissWithAction(resolvedButtons[0].onPress);
    } else {
      dismissWithAction();
    }
  };

  const getButtonStyle = (btn: AlertButton, index: number) => {
    if (btn.style === 'cancel') {
      return {
        container: 'bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700',
        text: 'text-slate-800 dark:text-slate-200',
      };
    }
    if (btn.style === 'destructive') {
      return {
        container: 'bg-red-700/25 border border-red-500/50',
        text: 'text-red-700 dark:text-red-300',
      };
    }
    const isPrimary =
      resolvedButtons.length === 1 || index === resolvedButtons.length - 1;
    if (isPrimary) {
      return {
        container: `${visuals.primaryBtnClass} border`,
        text: 'text-white',
      };
    }
    return {
      container: 'bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700',
      text: 'text-slate-800 dark:text-slate-200',
    };
  };

  return (
    <Modal
      visible={Boolean(current)}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleHardwareClose}
    >
      <View className="flex-1 bg-black/75 justify-center items-center px-5">
        <View className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700/90 rounded-2xl overflow-hidden max-w-sm w-full">
          <View className={`h-[3px] w-full ${visuals.barClass}`} />

          <View className="p-5">
            <View className="flex-row items-start gap-3">
              <View
                className={`w-10 h-10 rounded-xl border items-center justify-center shrink-0 ${visuals.badgeClass}`}
              >
                <SetaIcon name={visuals.icon} size={20} color={visuals.iconColor} />
              </View>

              <View className="flex-1 min-w-0 pt-0.5">
                <Text className="text-slate-900 dark:text-white text-base font-bold leading-5">
                  {current.title}
                </Text>
                {current.message ? (
                  <Text className="text-slate-700 dark:text-slate-300 text-sm leading-5 mt-2">
                    {current.message}
                  </Text>
                ) : null}
              </View>
            </View>

            <View
              className={`mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 ${
                isTwoButtons ? 'flex-row gap-2.5' : 'gap-2.5'
              }`}
            >
              {resolvedButtons.map((btn, idx) => {
                const btnStyle = getButtonStyle(btn, idx);
                const label = btn.text || 'Aceptar';
                return (
                  <Pressable
                    key={`${current.id}-${idx}-${label}`}
                    onPress={() => dismissWithAction(btn.onPress)}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    className={`min-h-[44px] px-4 rounded-xl items-center justify-center ${
                      isTwoButtons ? 'flex-1' : 'w-full'
                    } ${btnStyle.container}`}
                    style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
                  >
                    <Text
                      className={`text-sm font-semibold text-center ${btnStyle.text}`}
                      numberOfLines={1}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};
