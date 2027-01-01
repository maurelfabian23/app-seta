// app/(fiscal)/_layout.tsx
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { useAuthStore } from '@/src/stores/authStore';
import { useAppTheme } from '@/src/stores/themeStore';

export default function FiscalLayout() {
  const { session, profile, profileResolved } = useAuthStore();
  const { colors } = useAppTheme();

  if (!session || !profileResolved || (profile?.role !== 'fiscal' && profile?.role !== 'cobrador')) {
    return <View className="flex-1 bg-slate-50 dark:bg-[#0B1120]" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.canvas },
      }}
    />
  );
}
