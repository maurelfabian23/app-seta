// app/(admin)/_layout.tsx
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { useAuthStore } from '@/src/stores/authStore';

export default function AdminLayout() {
  const { session, profile, profileResolved } = useAuthStore();

  if (!session || !profileResolved || profile?.role !== 'admin') {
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
