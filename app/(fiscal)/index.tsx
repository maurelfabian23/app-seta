// app/(fiscal)/index.tsx
import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, RefreshControl, Platform, StatusBar } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '@/src/stores/authStore';
import { authService } from '@/src/services/auth';
import { supabase } from '@/src/services/supabase';
import { ActionButton } from '@/src/components/ActionButton';
import { SetaIcon } from '@/src/components/SetaIcon';

export default function FiscalDashboardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const statusBarTop =
    insets.top > 0 ? insets.top : Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0;
  const { profile } = useAuthStore();
  const [refreshing, setRefreshing] = useState(false);
  const [inspectionsCount, setInspectionsCount] = useState(0);

  const fetchFiscalData = async () => {
    if (!profile?.id) return;
    try {
      const { count } = await supabase
        .from('inspections')
        .select('*', { count: 'exact', head: true })
        .eq('inspector_id', profile.id);
      setInspectionsCount(count || 0);
    } catch (err) {
      console.warn('Error cargando fiscal:', err);
    }
  };

  useEffect(() => {
    fetchFiscalData();
  }, [profile?.id]);

  return (
    <View className="flex-1 bg-[#0B1120]" style={{ paddingTop: statusBarTop }}>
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
              await fetchFiscalData();
              setRefreshing(false);
            }}
            tintColor="#f59e0b"
          />
        }
      >
        <View className="bg-slate-900 border border-slate-800 p-5 rounded-2xl mb-5">
          <View className="flex-row justify-between items-center mb-2">
            <View className="flex-row items-center gap-1.5 bg-amber-500/15 border border-amber-500/40 px-2.5 py-1 rounded-full">
              <SetaIcon name="shield" size={13} color="#f59e0b" />
              <Text className="text-amber-300 text-xs font-semibold">
                {profile?.role === 'cobrador' ? 'Recaudador' : 'Inspector fiscal'}
              </Text>
            </View>
            <Text className="text-slate-300 text-xs font-mono font-semibold">
              Placa {profile?.badge_number || 'F-2026'}
            </Text>
          </View>

          <Text className="text-white text-xl font-bold">{profile?.full_name || 'Fiscal SETA'}</Text>
          <Text className="text-slate-400 text-xs mt-1 font-mono">
            {profile?.doc_type}-{profile?.doc_number}
          </Text>
          <Text className="text-slate-400 text-xs mt-0.5">{profile?.municipio}</Text>

          <View className="mt-4 pt-3 border-t border-slate-800 flex-row justify-between items-center">
            <Text className="text-slate-400 text-xs">Actas de inspección emitidas</Text>
            <Text className="text-amber-400 font-bold text-xl font-mono">{inspectionsCount}</Text>
          </View>
        </View>

        <View className="mb-4">
          <ActionButton
            label="Escanear código QR en sitio"
            icon="camera"
            variant="primary"
            onPress={() => router.push('/(fiscal)/escanear-qr' as any)}
          />
          <Text className="text-slate-400 text-xs mt-2 text-center">
            Verifica solvencia real, obligaciones abiertas y levanta actas con monto editable.
          </Text>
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
