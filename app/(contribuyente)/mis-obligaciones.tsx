// app/(contribuyente)/mis-obligaciones.tsx
import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ScreenHeader } from '@/src/components/ScreenHeader';
import { PaginationBar } from '@/src/components/PaginationBar';
import { ActionButton } from '@/src/components/ActionButton';
import { useAuthStore } from '@/src/stores/authStore';
import { authService } from '@/src/services/auth';
import { obligationService } from '@/src/services/obligationService';
import { formatBs, getCategoryLabel, getObligationStatusMeta } from '@/src/constants/theme';
import { showAlert } from '@/src/utils/alert';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';
import { Obligation } from '@/src/types';

const STATUS_FILTERS = [
  { key: 'all', label: 'Todas' },
  { key: 'pending', label: 'Pendientes' },
  { key: 'partial', label: 'Parciales' },
  { key: 'expired', label: 'Vencidas' },
  { key: 'paid', label: 'Pagadas' },
];

export default function MisObligacionesScreen() {
  const router = useRouter();
  const kb = useKeyboardAvoidance();
  const params = useLocalSearchParams<{ focusId?: string }>();
  const queryClient = useQueryClient();
  const { user, profile, setProfile } = useAuthStore();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [dismissedFocus, setDismissedFocus] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const pageSize = 8;

  const activeFocusId = !dismissedFocus && params.focusId ? String(params.focusId) : null;

  const { data: oblRes, isLoading: loading, refetch } = useQuery({
    queryKey: ['mis-obligaciones', profile?.id, statusFilter, appliedSearch, page],
    enabled: Boolean(profile?.id),
    queryFn: () =>
      obligationService.getObligationsPaginated({
        taxpayerId: profile!.id,
        status: statusFilter,
        search: appliedSearch,
        page,
        pageSize,
      }),
  });

  const { data: focusedObligation } = useQuery({
    queryKey: ['obligation-detail', activeFocusId],
    enabled: Boolean(activeFocusId),
    queryFn: () => obligationService.getObligationById(activeFocusId!),
  });

  const items = useMemo(() => {
    const base = oblRes?.items || [];
    if (!activeFocusId) return base;
    const matchInList = base.find((o) => o.id === activeFocusId);
    if (matchInList) {
      return [matchInList, ...base.filter((o) => o.id !== activeFocusId)];
    }
    if (focusedObligation) {
      return [focusedObligation, ...base];
    }
    return base;
  }, [oblRes?.items, activeFocusId, focusedObligation]);

  const total = oblRes?.total || 0;

  const handleApplyCredit = async (obl: Obligation) => {
    const credit = Number(profile?.credit_balance || 0);
    if (credit <= 0) return;

    showAlert(
      'Aplicar saldo a favor',
      `¿Aplicar tu saldo a favor (${formatBs(credit)}) a la obligación ${obl.planilla_code}?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Aplicar crédito',
          onPress: async () => {
            setApplyingId(obl.id);
            try {
              const res = await obligationService.applyCreditToObligation(obl.id);
              if (res._queuedOffline) {
                showAlert(
                  'Guardado en cola sin conexión',
                  `La aplicación de saldo a favor a la planilla ${obl.planilla_code} quedó en cola y se procesará automáticamente al reconectarte.`
                );
              } else {
                if (user?.id) {
                  const updated = await authService.getUserProfile(user.id);
                  if (updated) setProfile(updated);
                }
                showAlert(
                  'Crédito aplicado',
                  `Aplicado: ${formatBs(res.applied_amount)}\nComprobante: ${res.receipt_serial}\nSaldo a favor restante: ${formatBs(res.remaining_credit)}`
                );
                await queryClient.invalidateQueries({ queryKey: ['mis-obligaciones'] });
                await queryClient.invalidateQueries({ queryKey: ['contribuyente-dashboard'] });
              }
            } catch (err: any) {
              showAlert('Error', err.message || 'No se pudo aplicar el crédito.');
            } finally {
              setApplyingId(null);
            }
          },
        },
      ]
    );
  };

  return (
    <KeyboardAvoidingView
      behavior={kb.behavior}
      enabled={kb.enabled}
      style={kb.style}
      className="flex-1 bg-slate-50 dark:bg-[#0B1120]"
    >
      <ScreenHeader
        title="Mis obligaciones"
        subtitle="Saldos reales, vencimientos y créditos"
        fallbackRoute="/(contribuyente)"
      />

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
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
        ListHeaderComponent={
          <View className="max-w-3xl w-full mx-auto mb-3">
            {activeFocusId && (
              <View className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3 mb-3 flex-row items-center justify-between gap-2">
                <Text className="text-amber-700 dark:text-amber-300 text-xs font-semibold flex-1">
                  Mostrando primero la obligación seleccionada desde tu notificación.
                </Text>
                <Pressable
                  onPress={() => setDismissedFocus(true)}
                  accessibilityRole="button"
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                >
                  <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold">Ocultar aviso</Text>
                </Pressable>
              </View>
            )}

            <View className="bg-sky-500/10 border border-sky-500/40 rounded-xl p-4 mb-4 flex-row justify-between items-center">
              <View className="flex-1 mr-2">
                <Text className="text-sky-700 dark:text-sky-300 text-xs font-bold">Saldo a favor disponible</Text>
                <Text className="text-slate-700 dark:text-slate-300 text-xs mt-0.5">
                  Crédito aplicable a obligaciones abiertas.
                </Text>
              </View>
              <Text className="text-sky-700 dark:text-sky-400 text-lg font-bold font-mono">
                {formatBs(profile?.credit_balance || 0)}
              </Text>
            </View>

            <View className="flex-row gap-2 mb-3">
              <TextInput
                value={search}
                onChangeText={setSearch}
                onSubmitEditing={() => {
                  setAppliedSearch(search.trim());
                  setPage(1);
                }}
                placeholder="Buscar por planilla o concepto"
                placeholderTextColor="#64748b"
                accessibilityLabel="Buscar obligación por planilla o concepto"
                className="flex-1 min-h-[44px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 text-sm text-slate-900 dark:text-white"
              />
              <ActionButton
                label="Buscar"
                compact
                onPress={() => {
                  setAppliedSearch(search.trim());
                  setPage(1);
                }}
              />
            </View>

            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={STATUS_FILTERS}
              keyExtractor={(f) => f.key}
              contentContainerStyle={{ gap: 6, paddingBottom: 8 }}
              renderItem={({ item: f }) => (
                <Pressable
                  onPress={() => {
                    setStatusFilter(f.key);
                    setPage(1);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: statusFilter === f.key }}
                  className={`min-h-[38px] px-3.5 rounded-xl border justify-center ${
                    statusFilter === f.key ? 'bg-amber-600 border-amber-500' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <Text className={`text-xs font-semibold ${statusFilter === f.key ? 'text-white' : 'text-slate-700 dark:text-slate-300'}`}>
                    {f.label}
                  </Text>
                </Pressable>
              )}
            />
            {loading && <ActivityIndicator size="large" color="#f59e0b" className="my-6" />}
          </View>
        }
        ListEmptyComponent={
          !loading ? (
            <View className="max-w-3xl w-full mx-auto py-8 items-center border-y border-slate-200 dark:border-slate-800">
              <Text className="text-slate-600 dark:text-slate-400 text-xs">No se encontraron obligaciones con estos filtros.</Text>
            </View>
          ) : undefined
        }
        renderItem={({ item: obl }) => {
          const meta = getObligationStatusMeta(obl.status);
          const remaining = Number(obl.remaining_amount ?? Math.max(0, obl.amount - obl.paid_amount));
          const inReview = Number(obl.pending_payments_amount || 0);
          const effectiveRemaining = Number(obl.effective_remaining ?? Math.max(0, remaining - inReview));
          const canPay = obl.status !== 'paid' && obl.status !== 'rejected' && effectiveRemaining > 0;
          const canApplyCredit = canPay && Number(profile?.credit_balance || 0) > 0;
          const isFocused = activeFocusId === obl.id;

          return (
            <View
              className={`max-w-3xl w-full mx-auto bg-white dark:bg-slate-900 border rounded-2xl p-4 mb-3 ${
                isFocused ? 'border-amber-500' : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              {isFocused && (
                <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold mb-1.5">
                  Registro seleccionado desde notificación
                </Text>
              )}
              <View className="flex-row justify-between items-start mb-2">
                <View className="flex-1 mr-2">
                  <Text className="text-amber-700 dark:text-amber-400 font-mono text-xs font-semibold">
                    {obl.planilla_code} | {getCategoryLabel(obl.category)}
                  </Text>
                  <Text className="text-slate-900 dark:text-white text-sm font-bold mt-0.5">{obl.concept}</Text>
                </View>
                <View className={`px-2.5 py-0.5 rounded-full border ${meta.bg} ${meta.border}`}>
                  <Text className={`text-[10px] font-semibold ${meta.text}`}>{meta.label}</Text>
                </View>
              </View>

              <View className="border-y border-slate-200 dark:border-slate-800 py-2.5 my-2 gap-1">
                <View className="flex-row justify-between">
                  <Text className="text-slate-600 dark:text-slate-400 text-xs">Emisión y vencimiento</Text>
                  <Text className="text-slate-800 dark:text-slate-200 text-xs font-mono">
                    {obl.issued_at} / {obl.due_date}
                  </Text>
                </View>
                <View className="flex-row justify-between">
                  <Text className="text-slate-600 dark:text-slate-400 text-xs">Total obligación</Text>
                  <Text className="text-slate-900 dark:text-white text-xs font-mono font-semibold">{formatBs(obl.amount)}</Text>
                </View>
                {Number(obl.late_fee_amount) > 0 && (
                  <View className="flex-row justify-between">
                    <Text className="text-rose-400 text-xs">Recargo por mora</Text>
                    <Text className="text-rose-400 text-xs font-mono font-semibold">+{formatBs(obl.late_fee_amount)}</Text>
                  </View>
                )}
                <View className="flex-row justify-between">
                  <Text className="text-emerald-700 dark:text-emerald-400 text-xs">Pagado aprobado</Text>
                  <Text className="text-emerald-700 dark:text-emerald-400 text-xs font-mono font-semibold">{formatBs(obl.paid_amount)}</Text>
                </View>
                {inReview > 0 && (
                  <View className="flex-row justify-between">
                    <Text className="text-amber-700 dark:text-amber-400 text-xs">En revisión</Text>
                    <Text className="text-amber-700 dark:text-amber-400 text-xs font-mono font-semibold">{formatBs(inReview)}</Text>
                  </View>
                )}
                <View className="flex-row justify-between pt-1">
                  <Text className="text-slate-800 dark:text-slate-200 text-xs font-bold">Saldo pendiente</Text>
                  <Text className="text-amber-700 dark:text-amber-400 text-sm font-mono font-bold">{formatBs(remaining)}</Text>
                </View>
              </View>

              {canPay && (
                <View className="flex-row gap-2 mt-2">
                  <View className="flex-1">
                    <ActionButton
                      label="Reportar pago"
                      compact
                      onPress={() =>
                        router.push({
                          pathname: '/(contribuyente)/crear-planilla' as any,
                          params: { obligationId: obl.id, amount: effectiveRemaining.toFixed(2) },
                        })
                      }
                    />
                  </View>
                  {canApplyCredit && (
                    <View className="flex-1">
                      <ActionButton
                        label="Usar saldo a favor"
                        variant="secondary"
                        compact
                        loading={applyingId === obl.id}
                        onPress={() => handleApplyCredit(obl)}
                      />
                    </View>
                  )}
                </View>
              )}

              {!canPay && obl.status !== 'paid' && inReview > 0 && (
                <Text className="text-amber-700 dark:text-amber-400 text-xs text-center font-semibold mt-1">
                  Pagos en revisión cubren el 100% del saldo pendiente.
                </Text>
              )}
            </View>
          );
        }}
        ListFooterComponent={
          <View className="max-w-3xl w-full mx-auto">
            <PaginationBar
              page={page}
              pageSize={pageSize}
              total={total}
              loading={loading}
              onChangePage={(p) => setPage(p)}
            />
          </View>
        }
      />
    </KeyboardAvoidingView>
  );
}
