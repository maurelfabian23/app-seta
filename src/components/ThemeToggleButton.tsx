// src/components/ThemeToggleButton.tsx
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { SetaIcon, SetaIconName } from './SetaIcon';
import { ThemePreference, useAppTheme } from '@/src/stores/themeStore';

interface ThemeToggleButtonProps {
  /** 'icon' para cabeceras y login; 'segmented' para pantallas de perfil */
  variant?: 'icon' | 'segmented';
  /** 'header' se usa sobre fondo azul institucional #071738; 'surface' sobre canvas adaptable */
  tone?: 'header' | 'surface';
}

const OPTIONS: { value: ThemePreference; label: string; icon: SetaIconName }[] = [
  { value: 'light', label: 'Claro', icon: 'sun' },
  { value: 'dark', label: 'Oscuro', icon: 'moon' },
  { value: 'system', label: 'Sistema', icon: 'monitor' },
];

export const ThemeToggleButton: React.FC<ThemeToggleButtonProps> = ({
  variant = 'icon',
  tone = 'surface',
}) => {
  const { isDark, preference, setPreference, toggleTheme } = useAppTheme();

  if (variant === 'icon') {
    const isHeaderTone = tone === 'header';
    return (
      <Pressable
        onPress={toggleTheme}
        accessibilityRole="button"
        accessibilityLabel={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
        hitSlop={6}
        className={
          isHeaderTone
            ? 'min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 items-center justify-center shrink-0'
            : 'min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 flex-row items-center gap-1.5 shrink-0'
        }
        style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}
      >
        <SetaIcon
          name={isDark ? 'sun' : 'moon'}
          size={16}
          color={isDark ? '#fbbf24' : '#0f172a'}
        />
        {!isHeaderTone && (
          <Text className="text-slate-700 dark:text-slate-200 text-xs font-semibold">
            {isDark ? 'Claro' : 'Oscuro'}
          </Text>
        )}
      </Pressable>
    );
  }

  return (
    <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
      <View className="mb-3">
        <Text className="text-slate-900 dark:text-white text-sm font-bold">
          Apariencia de la aplicación
        </Text>
        <Text className="text-slate-500 dark:text-slate-400 text-xs mt-0.5">
          Elige entre modo claro, modo oscuro o seguir el tema del dispositivo.
        </Text>
      </View>

      <View className="flex-row gap-2">
        {OPTIONS.map((opt) => {
          const active = preference === opt.value;
          return (
            <Pressable
              key={opt.value}
              onPress={() => setPreference(opt.value)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Tema ${opt.label}`}
              className={`flex-1 min-h-[44px] rounded-xl border flex-row items-center justify-center gap-1.5 px-2.5 py-2 ${
                active
                  ? 'bg-amber-600 border-amber-500'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
              }`}
              style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
            >
              <SetaIcon
                name={opt.icon}
                size={15}
                color={active ? '#ffffff' : isDark ? '#cbd5e1' : '#334155'}
              />
              <Text
                className={`text-xs font-semibold ${
                  active ? 'text-white' : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};
