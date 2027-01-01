// src/components/ScreenHeader.tsx
import React from 'react';
import { View, Text, Pressable, Platform, StatusBar } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SetaIcon } from './SetaIcon';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  fallbackRoute?: string;
  rightSlot?: React.ReactNode;
}

export const ScreenHeader: React.FC<ScreenHeaderProps> = ({
  title,
  subtitle,
  showBack = true,
  fallbackRoute,
  rightSlot,
}) => {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const statusBarTop =
    insets.top > 0 ? insets.top : Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0;

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else if (fallbackRoute) {
      router.replace(fallbackRoute as any);
    } else {
      router.replace('/' as any);
    }
  };

  return (
    <View
      className="bg-[#071738] border-b border-slate-800"
      style={{ paddingTop: statusBarTop }}
    >
      {/* Firma institucional Aragua: línea tricolor 2px */}
      <View className="h-[2px] w-full flex-row">
        <View className="flex-1 bg-amber-500" />
        <View className="flex-1 bg-red-700" />
        <View className="flex-1 bg-blue-700" />
      </View>

      <View className="px-4 py-3 flex-row items-center justify-between gap-2.5 max-w-3xl w-full mx-auto">
        <View className="flex-row items-center flex-1 min-w-0 gap-2.5">
          {showBack && (
            <Pressable
              onPress={handleBack}
              accessibilityRole="button"
              accessibilityLabel="Volver a la pantalla anterior"
              hitSlop={6}
              className="min-h-[40px] px-2.5 rounded-xl bg-slate-900/90 border border-slate-700 flex-row items-center gap-1.5 shrink-0"
              style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}
            >
              <SetaIcon name="arrow-left" size={15} color="#f59e0b" />
              <Text className="text-amber-400 font-semibold text-xs">Volver</Text>
            </Pressable>
          )}

          <View className="flex-1 min-w-0">
            <Text className="text-white text-base font-bold" numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text className="text-slate-400 text-xs mt-0.5" numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>

        {rightSlot ? <View className="shrink-0">{rightSlot}</View> : null}
      </View>
    </View>
  );
};
