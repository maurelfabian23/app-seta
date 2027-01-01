// app/(contribuyente)/_layout.tsx
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { useAuthStore } from '@/src/stores/authStore';

export default function ContribuyenteLayout() {
  const { session, profile, profileResolved } = useAuthStore();

  if (!session || !profileResolved || (profile && profile.role !== 'contribuyente')) {
    return <View className="flex-1 bg-[#0B1120]" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#0B1120' },
      }}
    />
  );
}
