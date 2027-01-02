// app/(contribuyente)/comprobantes.tsx
import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import QRCode from 'react-native-qrcode-svg';
import { ScreenHeader } from '@/src/components/ScreenHeader';
import { PaginationBar } from '@/src/components/PaginationBar';
import { ActionButton } from '@/src/components/ActionButton';
import { useAuthStore } from '@/src/stores/authStore';
import { supabase } from '@/src/services/supabase';
import { offlineSyncService, PendingPaymentQueueItem } from '@/src/services/offlineSyncService';
import { reportService } from '@/src/services/reportService';
import { detailedPdfGenerator } from '@/src/utils/detailedPdfGenerator';
import { exportService } from '@/src/utils/exportService';
import { formatBs, getPaymentStatusMeta, getTaxStatusMeta } from '@/src/constants/theme';
import { showAlert } from '@/src/utils/alert';
import { PaymentRecord } from '@/src/types';

export default function ComprobantesScreen() {
  const params = useLocalSearchParams<{ focusId?: string }>();
  const { profile } = useAuthStore();
  const [page, setPage] = useState(1);
  const [dismissedFocus, setDismissedFocus] = useState(false);
  const [syncingManual, setSyncingManual] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const pageSize = 8;

  const activeFocusId = !dismissedFocus && params.focusId ? String(params.focusId) : null;

  const statusMeta = getTaxStatusMeta(profile?.tax_status || 'deudor');

  const { data: signedQrToken } = useQuery({
    queryKey: ['signed-qr-token', profile?.id],
    enabled: Boolean(profile?.id),
    staleTime: 1000 * 60 * 60 * 6, // renovar cada 6 horas (expira en 24h)
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_my_signed_qr_token');
      if (error || !data) return null;
      return data as { v: number; uid: string; doc: string; exp: number; sig: string };
    },
  });

  const qrPayload = useMemo(() => {
    if (signedQrToken?.sig) {
      return JSON.stringify(signedQrToken);
    }
    return JSON.stringify({
      uid: profile?.id,
      doc: `${profile?.doc_type || 'V'}-${profile?.doc_number || ''}`,
    });
  }, [signedQrToken, profile?.id, profile?.doc_type, profile?.doc_number]);

  const { data: compData, isLoading: loading, refetch } = useQuery({
    queryKey: ['comprobantes', profile?.id, page],
    enabled: Boolean(profile?.id),
    queryFn: async () => {
      const queueItems = await offlineSyncService.getPendingPayments(profile!.id);
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      const { data, count, error } = await supabase
        .from('payments')
        .select('*, obligation:obligations(id, planilla_code, concept, category, status)', { count: 'exact' })
        .eq('taxpayer_id', profile!.id)
        .order('created_at', { ascending: false })
        .range(from, to);

      if (error) throw error;
      return {
        payments: (data || []) as Array<PaymentRecord & { obligation?: any }>,
        total: count || 0,
        offlineQueue: queueItems as PendingPaymentQueueItem[],
      };
    },
  });

  const { data: focusedPayment } = useQuery({
    queryKey: ['payment-detail', activeFocusId],
    enabled: Boolean(activeFocusId && profile?.id),
    queryFn: async () => {
      const { data } = await supabase
        .from('payments')
        .select('*, obligation:obligations(id, planilla_code, concept, category, status)')
        .eq('taxpayer_id', profile!.id)
        .eq('id', activeFocusId!)
        .maybeSingle();
      return (data || null) as (PaymentRecord & { obligation?: any }) | null;
    },
  });

  const payments = useMemo(() => {
    const base = compData?.payments || [];
    if (!activeFocusId) return base;
    const matchInList = base.find((p) => p.id === activeFocusId || p.obligation_id === activeFocusId);
    if (matchInList) {
      return [matchInList, ...base.filter((p) => p.id !== matchInList.id)];
    }
    if (focusedPayment) {
      return [focusedPayment, ...base];
    }
    return base;
  }, [compData?.payments, activeFocusId, focusedPayment]);

  const offlineQueue = compData?.offlineQueue || [];
  const total = compData?.total || 0;

  const handleForceSync = async () => {
    setSyncingManual(true);
    try {
      const { syncedCount } = await offlineSyncService.syncPendingPayments();
      if (syncedCount > 0) {
        showAlert('Sincronización completada', `Se enviaron ${syncedCount} pago(s) pendientes.`);
        setPage(1);
        await refetch();
      } else {
        showAlert('Sin cambios', 'No hay pagos pendientes o no hay conexión disponible.');
      }
    } catch (e: any) {
      showAlert('Error', e.message || 'No se pudo sincronizar.');
    } finally {
      setSyncingManual(false);
    }
  };

  const handleExportAccountPdf = async () => {
    if (!profile?.id) return;
    setGeneratingPdf(true);
    try {
      const reportData = await reportService.getTaxpayerDetailedReport(profile.id);
      await detailedPdfGenerator.exportDetailedAuditReportPdf(reportData);
    } catch (e: any) {
      showAlert('Error', e.message || 'No se pudo generar el estado de cuenta PDF.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  return (
    <View className="flex-1 bg-slate-50 dark:bg-[#0B1120]">
      <ScreenHeader
        title="Carnet QR y comprobantes"
        subtitle="Verificación en sitio y recibos conciliados"
        fallbackRoute="/(contribuyente)"
      />

      <FlatList
        data={payments}
        keyExtractor={(p) => p.id}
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
          <View className="max-w-3xl w-full mx-auto">
            {activeFocusId && (
              <View className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3 mb-4 flex-row items-center justify-between gap-2">
                <Text className="text-amber-700 dark:text-amber-300 text-xs font-semibold flex-1">
                  Comprobante seleccionado desde tu notificación resaltado al inicio del historial.
                </Text>
                <Pressable
                  onPress={() => setDismissedFocus(true)}
                  accessibilityRole="button"
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                >
                  <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold">Ocultar</Text>
                </Pressable>
              </View>
            )}
            <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 items-center mb-5">
              <Text className="text-slate-600 dark:text-slate-400 text-xs font-semibold mb-1">Carnet digital de fiscalización</Text>
              <Text className="text-slate-900 dark:text-white text-base font-bold mb-4 text-center">
                {profile?.full_name || 'Contribuyente'}
              </Text>

              <View className="p-4 bg-white rounded-2xl mb-4">
                <QRCode value={qrPayload} size={170} color="#071738" backgroundColor="#ffffff" />
              </View>

              <View className={`px-3 py-1 rounded-full border mb-2 ${statusMeta.bg} ${statusMeta.border}`}>
                <Text className={`text-xs font-semibold ${statusMeta.text}`}>{statusMeta.label}</Text>
              </View>

              <Text className="text-xs text-slate-600 dark:text-slate-400 text-center font-mono">
                {profile?.doc_type}-{profile?.doc_number}
              </Text>
              <Text className="text-xs text-slate-600 dark:text-slate-400 text-center mt-1">
                Presenta este código ante el fiscal SETA para verificación inmediata.
              </Text>
            </View>

            {offlineQueue.length > 0 && (
              <View className="mb-5">
                <View className="flex-row justify-between items-center mb-2">
                  <Text className="text-amber-700 dark:text-amber-400 text-sm font-bold">
                    Cola sin conexión ({offlineQueue.length})
                  </Text>
                  <ActionButton
                    label="Sincronizar"
                    icon="sync"
                    compact
                    loading={syncingManual}
                    onPress={handleForceSync}
                  />
                </View>
                {offlineQueue.map((item) => (
                  <View key={item.local_id} className="py-3 border-b border-amber-500/30">
                    <Text className="text-slate-900 dark:text-white font-semibold text-xs">{item.concept}</Text>
                    <Text className="text-slate-600 dark:text-slate-400 text-xs font-mono">
                      Ref: {item.reference_number} | {formatBs(item.amount)}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            <View className="flex-row justify-between items-center mb-3">
              <Text className="text-slate-700 dark:text-slate-300 text-sm font-bold">Historial de pagos ({total})</Text>
              <ActionButton
                label="Estado de cuenta"
                icon="download"
                variant="secondary"
                compact
                loading={generatingPdf}
                onPress={handleExportAccountPdf}
              />
            </View>

            {loading && <ActivityIndicator size="large" color="#f59e0b" className="my-6" />}
          </View>
        }
        ListEmptyComponent={
          !loading ? (
            <View className="max-w-3xl w-full mx-auto py-8 items-center border-y border-slate-200 dark:border-slate-800">
              <Text className="text-slate-600 dark:text-slate-400 text-xs">Aún no posees pagos registrados.</Text>
            </View>
          ) : undefined
        }
        renderItem={({ item: p }) => {
          const badge = getPaymentStatusMeta(p.status);
          const isFocused = Boolean(activeFocusId && (p.id === activeFocusId || p.obligation_id === activeFocusId));
          return (
            <View
              className={`max-w-3xl w-full mx-auto bg-white dark:bg-slate-900 border rounded-2xl p-4 mb-3 ${
                isFocused ? 'border-amber-500' : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              {isFocused && (
                <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold mb-1.5">
                  Comprobante seleccionado desde notificación
                </Text>
              )}
              <View className="flex-row justify-between items-start mb-2">
                <View className="flex-1 mr-2">
                  <Text className="text-amber-700 dark:text-amber-400 text-xs font-mono font-semibold">
                    {p.obligation?.planilla_code || 'Planilla'} | Ref: {p.reference_number}
                  </Text>
                  <Text className="text-slate-900 dark:text-white font-bold text-sm mt-0.5">
                    {p.obligation?.concept || 'Pago tributario'}
                  </Text>
                </View>
                <View className={`px-2.5 py-0.5 rounded-full border ${badge.bg} ${badge.border}`}>
                  <Text className={`text-[10px] font-semibold ${badge.text}`}>{badge.label}</Text>
                </View>
              </View>

              <View className="flex-row justify-between items-center pt-2 border-t border-slate-200 dark:border-slate-800">
                <Text className="text-slate-600 dark:text-slate-400 text-xs font-mono">
                  {p.payment_date} | {p.payment_method.replace('_', ' ')}
                </Text>
                <Text className="text-slate-900 dark:text-white font-bold text-sm font-mono">{formatBs(p.amount)}</Text>
              </View>

              {Number(p.credit_generated) > 0 && (
                <Text className="text-sky-700 dark:text-sky-400 text-xs mt-1.5 font-semibold">
                  Saldo a favor acreditado: {formatBs(p.credit_generated)}
                </Text>
              )}

              {p.status === 'rejected' && p.rejection_reason && (
                <Text className="text-red-700 dark:text-red-400 text-xs mt-1.5">
                  Motivo: {p.rejection_reason}
                </Text>
              )}

              {p.status === 'approved' && (
                <View className="mt-3">
                  <ActionButton
                    label={`Descargar comprobante (${p.receipt_serial || 'Oficial'})`}
                    icon="download"
                    variant="secondary"
                    compact
                    onPress={() =>
                      exportService.exportReceiptPdf({
                        payment: p,
                        taxpayerName: profile?.full_name || 'Contribuyente',
                        taxpayerDoc: `${profile?.doc_type || 'V'}-${profile?.doc_number || ''}`,
                        taxpayerAddress: profile?.direccion_fiscal,
                        planillaCode: p.obligation?.planilla_code || 'SETA',
                        concept: p.obligation?.concept || 'Pago tributario',
                        category: p.obligation?.category || 'tfr',
                      })
                    }
                  />
                </View>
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
    </View>
  );
}
