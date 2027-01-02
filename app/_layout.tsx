// app/_layout.tsx
import '../global.css';
import React, { useEffect, useState } from 'react';
import { Appearance, Platform, View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { Stack, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import NetInfo from '@react-native-community/netinfo';
import { isSupabaseConfigured, supabase } from '@/src/services/supabase';
import { useAuthStore } from '@/src/stores/authStore';
import { useAppTheme, useThemeStore } from '@/src/stores/themeStore';
import { authService } from '@/src/services/auth';
import { offlineSyncService, subscribePaymentQueue } from '@/src/services/offlineSyncService';
import { offlineActionQueue, subscribeOfflineQueue } from '@/src/services/offlineActionQueue';
import { notificationService } from '@/src/services/notificationService';
import { hydrateQueryCache, schedulePersistQueryCache, queryClient } from '@/src/lib/queryClient';
import { AnimatedSplashOverlay } from '@/src/components/AnimatedSplashOverlay';
import { SetaIcon } from '@/src/components/SetaIcon';
import { AppAlertModal } from '@/src/components/AppAlertModal';
import { OfflineQueueModal } from '@/src/components/OfflineQueueModal';
import { TopBannerInsetContext, useRawStatusBarTop } from '@/src/hooks/useStatusBarTop';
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
                {__DEV__
                  ? this.state.errorMessage
                  : 'Ocurrió un inconveniente inesperado al renderizar la pantalla. Pulsa Reintentar para continuar.'}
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

function RootLayoutShell({
  isOffline,
  isLoading,
  pendingTotal,
  pendingFailed,
  onOpenQueue,
}: {
  isOffline: boolean;
  isLoading: boolean;
  pendingTotal: number;
  pendingFailed: number;
  onOpenQueue: () => void;
}) {
  const rawStatusBarTop = useRawStatusBarTop();
  const { colors } = useAppTheme();
  const hasTopBanner = !isSupabaseConfigured || isOffline || pendingTotal > 0;

  return (
    <TopBannerInsetContext.Provider value={hasTopBanner}>
      <View className="flex-1 bg-slate-50 dark:bg-[#0B1120]">
        {hasTopBanner && (
          <View className="bg-[#071738]" style={{ paddingTop: rawStatusBarTop }}>
            {!isSupabaseConfigured && (
              <View className="bg-red-700 px-4 py-2 items-center justify-center">
                <Text className="text-white text-xs font-semibold text-center">
                  Configuración de servidor incompleta en esta compilación.
                </Text>
              </View>
            )}
            {isOffline && (
              <Pressable
                onPress={pendingTotal > 0 ? onOpenQueue : undefined}
                accessibilityRole={pendingTotal > 0 ? 'button' : 'text'}
                className="bg-amber-700 px-4 py-2 flex-row items-center justify-center gap-2"
              >
                <SetaIcon name="wifi-off" size={14} color="#ffffff" />
                <Text className="text-white text-xs font-semibold shrink">
                  Sin conexión. {pendingTotal > 0 ? `${pendingTotal} operación(es) en cola local.` : 'Caché y cola local activos.'}
                </Text>
                {pendingTotal > 0 && (
                  <View className="bg-black/25 px-2 py-0.5 rounded-md">
                    <Text className="text-white text-xs font-semibold">Ver cola</Text>
                  </View>
                )}
              </Pressable>
            )}
            {!isOffline && pendingTotal > 0 && (
              <Pressable
                onPress={onOpenQueue}
                accessibilityRole="button"
                className={`${pendingFailed > 0 ? 'bg-red-800' : 'bg-[#071738] border-b border-amber-500/40'} px-4 py-2 flex-row items-center justify-center gap-2`}
              >
                <SetaIcon name="sync" size={14} color="#fbbf24" />
                <Text className="text-white text-xs font-semibold shrink">
                  {pendingFailed > 0
                    ? `${pendingFailed} operación(es) con error de sincronización`
                    : `${pendingTotal} operación(es) pendiente(s) de sincronizar`}
                </Text>
                <View className="bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 rounded-md">
                  <Text className="text-amber-300 text-xs font-semibold">Abrir</Text>
                </View>
              </Pressable>
            )}
          </View>
        )}
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.canvas },
          }}
        />
        <AnimatedSplashOverlay isLoading={isLoading} />
        <AppAlertModal />
      </View>
    </TopBannerInsetContext.Provider>
  );
}

function RootLayoutContent() {
  const { session, profile, profileResolved, isLoading, setAuth, setLoading } = useAuthStore();
  const hydrateTheme = useThemeStore((s) => s.hydrateTheme);
  const syncSystemTheme = useThemeStore((s) => s.syncSystemTheme);
  const segments = useSegments();
  const router = useRouter();
  const rootNavigationState = useRootNavigationState();
  const [isOffline, setIsOffline] = useState(false);
  const [pendingSummary, setPendingSummary] = useState({ total: 0, failed: 0 });
  const [queueModalVisible, setQueueModalVisible] = useState(false);

  useEffect(() => {
    hydrateTheme();

    const appearanceSub = Appearance.addChangeListener(() => {
      syncSystemTheme();
    });

    let mediaQuery: MediaQueryList | null = null;
    const handleWebMediaChange = () => syncSystemTheme();
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia) {
      mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      mediaQuery.addEventListener?.('change', handleWebMediaChange);
    }

    hydrateQueryCache();
    const unsubCache = queryClient.getQueryCache().subscribe(() => {
      schedulePersistQueryCache();
    });
    return () => {
      appearanceSub.remove();
      mediaQuery?.removeEventListener?.('change', handleWebMediaChange);
      unsubCache();
    };
  }, [hydrateTheme, syncSystemTheme]);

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
    let unsubActions: (() => void) | undefined;
    let unsubPayments: (() => void) | undefined;

    const refreshPending = async () => {
      try {
        const summary = await offlineActionQueue.getTotalPendingSummary();
        setPendingSummary({ total: summary.total, failed: summary.failed });
      } catch (_) {}
    };

    try {
      offlineSyncService.initDatabase();
    } catch (err) {
      console.warn('Error iniciando BD offline:', err);
    }

    refreshPending();
    unsubActions = subscribeOfflineQueue(refreshPending);
    unsubPayments = subscribePaymentQueue(refreshPending);

    try {
      unsubNetState = NetInfo.addEventListener(async (state) => {
        const offline = state.isConnected === false;
        setIsOffline(offline);

        if (state.isConnected && state.isInternetReachable !== false) {
          try {
            const res = await offlineActionQueue.syncAllOfflineQueues();
            await refreshPending();
            if (res.totalSynced > 0) {
              const detailParts: string[] = [];
              if (res.syncedPayments > 0) detailParts.push(`${res.syncedPayments} pago(s)`);
              if (res.syncedActions > 0) detailParts.push(`${res.syncedActions} operación(es)`);
              showAlert(
                'Sincronización completada',
                `Se enviaron ${detailParts.join(' y ')} guardado(s) sin conexión al servidor del SETA.`
              );
            }
          } catch (err) {
            console.warn('Error sincronizando colas offline:', err);
          }
        }
      });
    } catch (err) {
      console.warn('Error listener NetInfo:', err);
    }

    return () => {
      unsubNetState?.();
      unsubActions?.();
      unsubPayments?.();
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

  const { isDark } = useAppTheme();

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <QueryClientProvider client={queryClient}>
        <ExpoStatusBar style={isDark ? 'light' : 'dark'} />
        <RootLayoutShell
          isOffline={isOffline}
          isLoading={isLoading}
          pendingTotal={pendingSummary.total}
          pendingFailed={pendingSummary.failed}
          onOpenQueue={() => setQueueModalVisible(true)}
        />
        <OfflineQueueModal
          visible={queueModalVisible}
          onClose={() => setQueueModalVisible(false)}
        />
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
