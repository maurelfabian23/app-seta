// app/_layout.tsx
import '../global.css';
import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { Stack, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import NetInfo from '@react-native-community/netinfo';
import { isSupabaseConfigured, supabase } from '@/src/services/supabase';
import { useAuthStore } from '@/src/stores/authStore';
import { authService } from '@/src/services/auth';
import { offlineSyncService } from '@/src/services/offlineSyncService';
import { notificationService } from '@/src/services/notificationService';
import { hydrateQueryCache, schedulePersistQueryCache, queryClient } from '@/src/lib/queryClient';
import { SetaLogo } from '@/src/components/SetaLogo';
import { SetaIcon } from '@/src/components/SetaIcon';
import { showAlert } from '@/src/utils/alert';

try {
  (StyleSheet as any).setFlag?.('darkMode', 'class');
} catch (_) {}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      errorMessage: error?.message || String(error || 'Error inesperado en la aplicación.'),
    };
  }

  componentDidCatch(error: Error) {
    console.error('[SETA ErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <View className="flex-1 bg-[#0B1120] justify-center items-center p-6">
          <View className="bg-slate-900 border border-red-500/40 rounded-2xl p-5 max-w-md w-full">
            <Text className="text-red-400 text-base font-bold mb-2">
              Error de ejecución en SETA Aragua
            </Text>
            <ScrollView className="max-h-48 mb-4">
              <Text className="text-slate-300 text-xs font-mono leading-5">
                {this.state.errorMessage}
              </Text>
            </ScrollView>
            <Pressable
              onPress={() => this.setState({ hasError: false, errorMessage: '' })}
              accessibilityRole="button"
              className="min-h-[44px] bg-amber-600 rounded-xl items-center justify-center"
            >
              <Text className="text-white text-sm font-bold">Reintentar</Text>
            </Pressable>
          </View>
        </View>
      );
    }
    return this.props.children;
  }
}

function RootLayoutContent() {
  const { session, profile, profileResolved, isLoading, setAuth, setLoading } = useAuthStore();
  const segments = useSegments();
  const router = useRouter();
  const rootNavigationState = useRootNavigationState();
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
    let authSeq = 0;

    async function handleAuthChange(newSession: any) {
      const currentSeq = ++authSeq;
      if (!isMounted) return;

      if (newSession?.user) {
        const userProfile = await authService.getUserProfile(newSession.user.id);
        if (!isMounted || currentSeq !== authSeq) return;

        if (userProfile && !userProfile.is_active) {
          await supabase.auth.signOut();
          if (!isMounted || currentSeq !== authSeq) return;
          setAuth(null, null, false);
          return;
        }

        setAuth(newSession, userProfile, false);
        if (userProfile?.id) {
          notificationService.registerForPushNotificationsAsync(userProfile.id);
        }
      } else {
        setAuth(null, null, false);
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
    let unsubNetState: (() => void) | undefined;
    let unsubSync: (() => void) | undefined;

    try {
      offlineSyncService.initDatabase();
    } catch (err) {
      console.warn('Error iniciando BD offline:', err);
    }

    try {
      unsubNetState = NetInfo.addEventListener((state) => {
        setIsOffline(state.isConnected === false);
      });
    } catch (err) {
      console.warn('Error listener NetInfo:', err);
    }

    try {
      unsubSync = offlineSyncService.initOfflineSyncListener((syncedCount) => {
        showAlert(
          'Sincronización completada',
          `Se enviaron ${syncedCount} pago(s) guardados sin conexión al servidor del SETA.`
        );
      });
    } catch (err) {
      console.warn('Error listener offlineSync:', err);
    }

    return () => {
      unsubNetState?.();
      unsubSync?.();
    };
  }, []);

  useEffect(() => {
    if (isLoading || !rootNavigationState?.key) return;
    const rootSegment = (segments as string[])[0];

    if (!session) {
      if (rootSegment !== '(auth)') {
        router.replace('/(auth)/login' as any);
      }
      return;
    }

    if (!profileResolved) return;
    if (profile && profile.auth_user_id && profile.auth_user_id !== session.user.id) return;

    const userRole = profile?.role;

    if (userRole === 'admin') {
      if (rootSegment !== '(admin)') {
        router.replace('/(admin)' as any);
      }
    } else if (userRole === 'fiscal' || userRole === 'cobrador') {
      if (rootSegment !== '(fiscal)') {
        router.replace('/(fiscal)' as any);
      }
    } else if (userRole === 'contribuyente' || !profile) {
      if (rootSegment !== '(contribuyente)') {
        router.replace('/(contribuyente)' as any);
      }
    }
  }, [session, profile, profileResolved, isLoading, segments, rootNavigationState?.key]);

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <QueryClientProvider client={queryClient}>
        <ExpoStatusBar style="light" />
        <View className="flex-1 bg-[#0B1120]">
          {!isSupabaseConfigured && (
            <View className="bg-red-700 px-4 py-2 items-center justify-center">
              <Text className="text-white text-xs font-semibold">
                Configuración de servidor incompleta en esta compilación.
              </Text>
            </View>
          )}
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

export default function RootLayout() {
  return (
    <AppErrorBoundary>
      <RootLayoutContent />
    </AppErrorBoundary>
  );
}
