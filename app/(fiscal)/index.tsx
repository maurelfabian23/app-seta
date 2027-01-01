// app/(fiscal)/index.tsx
import React, { useState } from 'react';
import { View, Text, ScrollView, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/src/stores/authStore';
import { useStatusBarTop } from '@/src/hooks/useStatusBarTop';
import { authService } from '@/src/services/auth';
import { supabase } from '@/src/services/supabase';
import { fiscalOfflineCache } from '@/src/services/fiscalOfflineCache';
import { ActionButton } from '@/src/components/ActionButton';
import { SetaIcon } from '@/src/components/SetaIcon';
import { ThemeToggleButton } from '@/src/components/ThemeToggleButton';

export default function FiscalDashboardScreen() {
  const router = useRouter();
  const statusBarTop = useStatusBarTop();
  const { profile } = useAuthStore();
  const [refreshing, setRefreshing] = useState(false);

  const { data: fiscalStats, refetch } = useQuery({
    queryKey: ['fiscal-dashboard', profile?.id],
    enabled: Boolean(profile?.id),
    queryFn: async () => {
      const [{ count }, cachedCount] = await Promise.all([
        supabase
          .from('inspections')
          .select('*', { count: 'exact', head: true })
          .eq('inspector_id', profile!.id),
        fiscalOfflineCache.refreshDirectory(),
      ]);
      return {
        inspectionsCount: count || 0,
        cachedTaxpayersCount: cachedCount || (await fiscalOfflineCache.getCount()),
      };
    },
  });

  const inspectionsCount = fiscalStats?.inspectionsCount ?? 0;

  return (
    <View className="flex-1 bg-slate-50 dark:bg-[#0B1120]" style={{ paddingTop: statusBarTop }}>
      <View className="h-[2px] w-full flex-row">
        <View className="flex-1 bg-amber-500" />
        <View className="flex-1 bg-red-700" />
        <View className="flex-1 bg-blue-700" />
      </View>

      <ScrollView
        className="flex-1"
        contentContainerClassName="p-4 pb-10 max-w-2xl w-full mx-auto"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await refetch();
              setRefreshing(false);
            }}
            tintColor="#f59e0b"
          />
        }
      >
        <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl mb-5">
          <View className="flex-row justify-between items-center mb-2">
            <View className="flex-row items-center gap-1.5 bg-amber-500/15 border border-amber-500/40 px-2.5 py-1 rounded-full">
              <SetaIcon name="shield" size={13} color="#f59e0b" />
              <Text className="text-amber-700 dark:text-amber-300 text-xs font-semibold">
                {profile?.role === 'cobrador' ? 'Recaudador' : 'Inspector fiscal'}
              </Text>
            </View>
            <Text className="text-slate-700 dark:text-slate-300 text-xs font-mono font-semibold">
              Placa {profile?.badge_number || 'F-2026'}
            </Text>
          </View>

          <Text className="text-slate-900 dark:text-white text-xl font-bold">{profile?.full_name || 'Fiscal SETA'}</Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs mt-1 font-mono">
            {profile?.doc_type}-{profile?.doc_number}
          </Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">{profile?.municipio}</Text>

          <View className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex-row justify-between items-center">
            <Text className="text-slate-600 dark:text-slate-400 text-xs">Actas de inspección emitidas</Text>
            <Text className="text-amber-700 dark:text-amber-400 font-bold text-xl font-mono">{inspectionsCount}</Text>
          </View>
        </View>

        <View className="mb-4">
          <ActionButton
            label="Escanear código QR en sitio"
            icon="camera"
            variant="primary"
            onPress={() => router.push('/(fiscal)/escanear-qr' as any)}
          />
          <Text className="text-slate-600 dark:text-slate-400 text-xs mt-2 text-center">
            Verifica solvencia real, obligaciones abiertas y levanta actas con monto editable.
          </Text>
        </View>

        <View className="mb-4">
          <ThemeToggleButton variant="segmented" />
        </View>

        <View className="mt-4">
          <ActionButton
            label="Cerrar sesión"
            icon="logout"
            variant="danger"
            onPress={() => authService.logout()}
          />
        </View>
      </ScrollView>
    </View>
  );
}
