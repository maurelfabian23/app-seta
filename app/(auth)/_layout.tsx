// app/(auth)/_layout.tsx
import { Stack } from 'expo-router';
import { useAppTheme } from '@/src/stores/themeStore';

export default function AuthLayout() {
  const { colors } = useAppTheme();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.canvas },
      }}
    />
  );
}
