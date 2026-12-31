// app/(fiscal)/_layout.tsx
import { Stack } from 'expo-router';

export default function FiscalLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#0B1120' },
      }}
    />
  );
}
