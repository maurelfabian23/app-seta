// app/_layout.tsx
import '../global.css';
import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, Text, StyleSheet } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import NetInfo from '@react-native-community/netinfo';
import { supabase } from '@/src/services/supabase';
import { useAuthStore } from '@/src/stores/authStore';
import { authService } from '@/src/services/auth';
import { offlineSyncService } from '@/src/services/offlineSyncService';
import { notificationService } from '@/src/services/notificationService';
import { hydrateQueryCache, schedulePersistQueryCache, queryClient } from '@/src/lib/queryClient';
import { SetaLogo } from '@/src/components/SetaLogo';
import { SetaIcon } from '@/src/components/SetaIcon';
import { showAlert } from '@/src/utils/alert';

(StyleSheet as any).setFlag?.('darkMode', 'class');

export default function RootLayout() {
  const { session, profile, isLoading, setSession, setProfile, setLoading } = useAuthStore();
  const segments = useSegments();
  const router = useRouter();
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.add('dark');
    }
    hydrateQueryCache();
    const unsubCache = queryClient.getQueryCache().subscribe(() => {
      schedulePersistQueryCache();
    });
    return () => unsubCache();
  }, []);

  useEffect(() => {
    let isMounted = true;
    let hasResolved = false;

    async function handleAuthChange(newSession: any) {
      if (!isMounted) return;
      setSession(newSession);

      if (newSession?.user) {
        const userProfile = await authService.getUserProfile(newSession.user.id);
        if (isMounted) {
          setProfile(userProfile);
          setLoading(false);
        }
        if (userProfile?.id) {
          notificationService.registerForPushNotificationsAsync(userProfile.id);
        }
      } else {
        if (isMounted) {
          setProfile(null);
          setLoading(false);
        }
      }
    }

    const safetyTimer = setTimeout(() => {
      if (isMounted && !hasResolved) {
        hasResolved = true;
        setLoading(false);
      }
    }, 2500);

    supabase.auth
      .getSession()
      .then(({ data: { session: initialSession } }) => {
        if (!hasResolved) {
          hasResolved = true;
          handleAuthChange(initialSession);
        }
      })
      .catch(() => {
        if (isMounted) setLoading(false);
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      hasResolved = true;
      handleAuthChange(currentSession);
    });

    return () => {
      isMounted = false;
      clearTimeout(safetyTimer);
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    offlineSyncService.initDatabase();

    const unsubNetState = NetInfo.addEventListener((state) => {
      setIsOffline(state.isConnected === false);
    });

    const unsubSync = offlineSyncService.initOfflineSyncListener((syncedCount) => {
      showAlert(
        'Sincronización completada',
        `Se enviaron ${syncedCount} pago(s) guardados sin conexión al servidor del SETA.`
      );
    });

    return () => {
      unsubNetState();
      unsubSync();
    };
  }, []);

  useEffect(() => {
    if (isLoading) return;
    const rootSegment = (segments as string[])[0];

    if (!session) {
      if (rootSegment !== '(auth)') {
        router.replace('/(auth)/login' as any);
      }
      return;
    }

    const userRole = profile?.role || 'contribuyente';

    if (userRole === 'admin') {
      if (rootSegment !== '(admin)') {
        router.replace('/(admin)' as any);
      }
    } else if (userRole === 'fiscal' || userRole === 'cobrador') {
      if (rootSegment !== '(fiscal)') {
        router.replace('/(fiscal)' as any);
      }
    } else {
      if (rootSegment !== '(contribuyente)') {
        router.replace('/(contribuyente)' as any);
      }
    }
  }, [session, profile, isLoading, segments]);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <View className="flex-1 bg-[#0B1120]">
          {isOffline && (
            <View className="bg-amber-700 px-4 py-2 flex-row items-center justify-center gap-2">
              <SetaIcon name="wifi-off" size={14} color="#ffffff" />
              <Text className="text-white text-xs font-semibold">
                Sin conexión. Los datos en caché y la cola local siguen activos.
              </Text>
            </View>
          )}
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: '#0B1120' },
            }}
          />
          {isLoading && (
            <View className="absolute inset-0 bg-[#0B1120] justify-center items-center p-6 z-50">
              <SetaLogo size="lg" variant="full" />
              <ActivityIndicator size="large" color="#f59e0b" className="mt-6" />
            </View>
          )}
        </View>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
