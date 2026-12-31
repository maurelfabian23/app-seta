// app/index.tsx
import React from 'react';
import { Redirect } from 'expo-router';
import { useAuthStore } from '@/src/stores/authStore';

export default function Index() {
  const { session, profile, isLoading } = useAuthStore();

  if (isLoading) return null;
  if (!session) return <Redirect href={'/(auth)/login' as any} />;

  const role = profile?.role || 'contribuyente';
  if (role === 'admin') return <Redirect href={'/(admin)' as any} />;
  if (role === 'fiscal' || role === 'cobrador') return <Redirect href={'/(fiscal)' as any} />;
  return <Redirect href={'/(contribuyente)' as any} />;
}
