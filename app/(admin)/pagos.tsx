// app/(admin)/pagos.tsx
import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  ActivityIndicator,
  Image,
  Modal,
  TextInput,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ScreenHeader } from '@/src/components/ScreenHeader';
import { PaginationBar } from '@/src/components/PaginationBar';
import { ActionButton } from '@/src/components/ActionButton';
import { SetaIcon } from '@/src/components/SetaIcon';
import { SignedStorageImage } from '@/src/components/SignedStorageImage';
import { adminService } from '@/src/services/adminService';
import { useAuthStore } from '@/src/stores/authStore';
import { exportService } from '@/src/utils/exportService';
import { formatBs, getCategoryLabel, getPaymentStatusMeta } from '@/src/constants/theme';
import { showAlert } from '@/src/utils/alert';
import { useRateLimit } from '@/src/hooks/useRateLimit';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';
import { PaymentObligationGroup, PaymentRecord } from '@/src/types';

const STATUS_TABS = [
  { key: 'pending', label: 'Pendientes' },
  { key: 'approved', label: 'Aprobados' },
  { key: 'rejected', label: 'Rechazados' },
  { key: 'all', label: 'Todos' },
];

export default function AdminPagosScreen() {
  const params = useLocalSearchParams<{ focusId?: string }>();
  const queryClient = useQueryClient();
  const kb = useKeyboardAvoidance();
  const modalKb = useKeyboardAvoidance(true);
  const { profile } = useAuthStore();
  const { runGuarded } = useRateLimit(1500);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [dismissedFocus, setDismissedFocus] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [selectedTaxpayer, setSelectedTaxpayer] = useState<PaymentObligationGroup['taxpayer'] | null>(null);
  const [rejectModal, setRejectModal] = useState<{ paymentId: string; ref: string } | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const pageSize = 8;

  const activeFocusId = !dismissedFocus && params.focusId ? String(params.focusId) : null;

  const { data: groupsRes, isLoading: loading, refetch } = useQuery({
    queryKey: ['admin-pagos', statusFilter, appliedSearch, page],
    queryFn: () =>
      adminService.getPaymentsGroupedPaginated({
        status: statusFilter,
        search: appliedSearch,
        page,
        pageSize,
      }),
  });

  const groups = useMemo(() => {
    const base = groupsRes?.items || [];
    if (!activeFocusId) return base;
    const match = base.find(
      (g) => g.obligation_id === activeFocusId || g.payments.some((p) => p.id === activeFocusId)
    );
    return match ? [match, ...base.filter((g) => g.obligation_id !== match.obligation_id)] : base;
  }, [groupsRes?.items, activeFocusId]);

  const total = groupsRes?.total || 0;

  const handleApprove = async (payment: PaymentRecord, group: PaymentObligationGroup) => {
    await runGuarded(async () => {
      setProcessingId(payment.id);
      try {
        const res = await adminService.approvePayment(payment.id, profile?.id);
        if (res._queuedOffline) {
          showAlert(
            'Guardado en cola sin conexión',
            `La aprobación del pago (Ref. ${payment.reference_number}) se guardó localmente y se aplicará automáticamente al reconectarte.`
          );
        } else {
          const surplusNote =
            Number(res.credit_generated) > 0
              ? `\n\nExcedente acreditado como saldo a favor (no reembolsable): ${formatBs(res.credit_generated)}\nNuevo saldo a favor: ${formatBs(res.new_credit_balance)}`
              : '';

          showAlert(
            'Pago aprobado y conciliado',
            `Comprobante oficial: ${res.receipt_serial}\nAplicado a ${group.planilla_code}: ${formatBs(res.applied_amount)}${surplusNote}`,
            [
              { text: 'Cerrar', style: 'cancel' },
              {
                text: 'Descargar PDF',
                onPress: () =>
                  exportService.exportReceiptPdf({
                    payment: {
                      ...payment,
                      status: 'approved',
                      receipt_serial: res.receipt_serial,
                      credit_generated: res.credit_generated,
                      reviewed_at: new Date().toISOString(),
                    },
                    taxpayerName: group.taxpayer.full_name,
                    taxpayerDoc: group.taxpayer.doc,
                    taxpayerAddress: group.taxpayer.direccion_fiscal,
                    planillaCode: group.planilla_code,
                    concept: group.concept,
                    category: group.category,
                  }),
              },
            ]
          );
          await queryClient.invalidateQueries({ queryKey: ['admin-pagos'] });
          await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
        }
      } catch (err: any) {
        showAlert('Error al aprobar', err.message || 'No se pudo aprobar el pago.');
      } finally {
        setProcessingId(null);
      }
    }, 'aprobar el pago');
  };

  const confirmReject = async () => {
    if (!rejectModal) return;
    await runGuarded(async () => {
      setProcessingId(rejectModal.paymentId);
      try {
        const res = await adminService.rejectPayment(
          rejectModal.paymentId,
          rejectReason.trim() || 'Referencia no localizada en estado de cuenta bancario.'
        );
        setRejectModal(null);
        setRejectReason('');
        showAlert(
          (res as any)?._queuedOffline ? 'Guardado en cola sin conexión' : 'Pago rechazado',
          (res as any)?._queuedOffline
            ? 'El rechazo del pago quedó en cola local y se enviará automáticamente al reconectarte.'
            : 'El contribuyente fue notificado del rechazo.'
        );
        await queryClient.invalidateQueries({ queryKey: ['admin-pagos'] });
        await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      } catch (err: any) {
        showAlert('Error', err.message || 'No se pudo rechazar el pago.');
      } finally {
        setProcessingId(null);
      }
    }, 'rechazar el pago');
  };

  return (
    <KeyboardAvoidingView
      behavior={kb.behavior}
      enabled={kb.enabled}
      style={kb.style}
      className="flex-1 bg-slate-50 dark:bg-[#0B1120]"
    >
      <ScreenHeader
        title="Gestión de pagos"
        subtitle="Agrupados por contribuyente y obligación"
        fallbackRoute="/(admin)"
      />

      <FlatList
        data={groups}
        keyExtractor={(g) => g.obligation_id}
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
                  Pago seleccionado desde notificación resaltado en la lista.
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

            <View className="flex-row gap-2 mb-3">
              <TextInput
                value={search}
                onChangeText={setSearch}
                onSubmitEditing={() => {
                  setAppliedSearch(search.trim());
                  setPage(1);
                }}
                placeholder="Buscar contribuyente, RIF, planilla o referencia"
                placeholderTextColor="#64748b"
                accessibilityLabel="Buscar pagos"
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
              data={STATUS_TABS}
              keyExtractor={(f) => f.key}
              contentContainerStyle={{ gap: 6, paddingBottom: 8 }}
              renderItem={({ item: f }) => (
                <Pressable
                  onPress={() => {
                    setStatusFilter(f.key as any);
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
              <Text className="text-slate-600 dark:text-slate-400 text-xs">No hay grupos de pagos para este filtro.</Text>
            </View>
          ) : undefined
        }
        renderItem={({ item: grp }) => {
          const isGroupFocused = Boolean(
            activeFocusId &&
              (grp.obligation_id === activeFocusId || grp.payments.some((px) => px.id === activeFocusId))
          );
          return (
          <View
            className={`max-w-3xl w-full mx-auto bg-white dark:bg-slate-900 border rounded-2xl p-4 mb-4 ${
              isGroupFocused ? 'border-amber-500' : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            {isGroupFocused && (
              <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold mb-2">
                Registro seleccionado desde notificación
              </Text>
            )}
            <View className="flex-row justify-between items-start pb-3 mb-3 border-b border-slate-200 dark:border-slate-800">
              <View className="flex-1 mr-2">
                <Text className="text-slate-900 dark:text-white font-bold text-sm">{grp.taxpayer.full_name}</Text>
                <Text className="text-amber-700 dark:text-amber-400 font-mono text-xs mt-0.5">
                  {grp.taxpayer.doc} | {grp.planilla_code}
                </Text>
                <Text className="text-slate-700 dark:text-slate-300 text-xs mt-1">
                  {getCategoryLabel(grp.category)}: {grp.concept}
                </Text>
              </View>
              <ActionButton
                label="Expediente"
                variant="secondary"
                compact
                onPress={() => setSelectedTaxpayer(grp.taxpayer)}
              />
            </View>

            <View className="flex-row justify-between border-b border-slate-200 dark:border-slate-800 pb-3 mb-3">
              <View>
                <Text className="text-slate-600 dark:text-slate-400 text-xs">Obligación</Text>
                <Text className="text-slate-900 dark:text-white font-mono font-semibold text-xs">{formatBs(grp.obligation_amount)}</Text>
              </View>
              <View>
                <Text className="text-slate-600 dark:text-slate-400 text-xs">Pagado</Text>
                <Text className="text-emerald-700 dark:text-emerald-400 font-mono font-semibold text-xs">{formatBs(grp.paid_amount)}</Text>
              </View>
              <View className="items-end">
                <Text className="text-slate-600 dark:text-slate-400 text-xs">Saldo restante</Text>
                <Text className="text-amber-700 dark:text-amber-400 font-mono font-bold text-xs">{formatBs(grp.remaining_amount)}</Text>
              </View>
            </View>

            <View className="gap-3">
              {grp.payments.map((p) => {
                const meta = getPaymentStatusMeta(p.status);
                const willSurplus = p.status === 'pending' && Number(p.amount) > Number(grp.remaining_amount);

                return (
                  <View key={p.id} className="pt-2 border-t border-slate-200 dark:border-slate-800/70">
                    <View className="flex-row justify-between items-start mb-1.5">
                      <View className="flex-1 mr-2">
                        <Text className="text-slate-900 dark:text-white font-semibold text-xs font-mono">
                          Ref: {p.reference_number} | Banco {p.bank_code || 'N/A'}
                        </Text>
                        <Text className="text-slate-600 dark:text-slate-400 text-xs">
                          {p.payment_method.replace('_', ' ')} | {p.payment_date}
                        </Text>
                      </View>
                      <View className="items-end">
                        <Text className="text-slate-900 dark:text-white font-bold font-mono text-sm">{formatBs(p.amount)}</Text>
                        <View className={`px-2 py-0.5 rounded-full border mt-1 ${meta.bg} ${meta.border}`}>
                          <Text className={`text-[10px] font-semibold ${meta.text}`}>{meta.label}</Text>
                        </View>
                      </View>
                    </View>

                    {willSurplus && (
                      <View className="bg-sky-500/10 border border-sky-500/40 rounded-lg p-2.5 my-2">
                        <Text className="text-sky-700 dark:text-sky-300 text-xs">
                          Al aprobar, el excedente ({formatBs(Number(p.amount) - Number(grp.remaining_amount))}) se acreditará automáticamente como saldo a favor (no reembolsable).
                        </Text>
                      </View>
                    )}

                    {p.receipt_url && (
                      <Pressable
                        onPress={() => setSelectedImage(p.receipt_url || null)}
                        accessibilityRole="button"
                        accessibilityLabel="Ampliar imagen del comprobante bancario"
                        className="my-2"
                      >
                        <SignedStorageImage
                          bucket="payment_receipts"
                          pathOrUrl={p.receipt_url}
                          alt={`Comprobante bancario referencia ${p.reference_number}`}
                          accessibilityLabel={`Comprobante bancario referencia ${p.reference_number}`}
                          className="w-full h-32 rounded-lg bg-slate-100 dark:bg-slate-950"
                          resizeMode="cover"
                        />
                        <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold mt-1">Ampliar comprobante</Text>
                      </Pressable>
                    )}

                    {p.status === 'pending' && (
                      <View className="flex-row gap-2 mt-2">
                        <View className="flex-1">
                          <ActionButton
                            label="Aprobar y emitir"
                            icon="check"
                            variant="success"
                            compact
                            loading={processingId === p.id}
                            onPress={() => handleApprove(p, grp)}
                          />
                        </View>
                        <View className="flex-1">
                          <ActionButton
                            label="Rechazar"
                            icon="close"
                            variant="danger"
                            compact
                            disabled={processingId === p.id}
                            onPress={() => {
                              setRejectModal({ paymentId: p.id, ref: p.reference_number });
                              setRejectReason('');
                            }}
                          />
                        </View>
                      </View>
                    )}

                    {p.status === 'approved' && (
                      <View className="mt-2">
                        <ActionButton
                          label={`Comprobante (${p.receipt_serial || 'Oficial'})`}
                          icon="download"
                          variant="secondary"
                          compact
                          onPress={() =>
                            exportService.exportReceiptPdf({
                              payment: p,
                              taxpayerName: grp.taxpayer.full_name,
                              taxpayerDoc: grp.taxpayer.doc,
                              taxpayerAddress: grp.taxpayer.direccion_fiscal,
                              planillaCode: grp.planilla_code,
                              concept: grp.concept,
                              category: grp.category,
                            })
                          }
                        />
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </View>
          );
        }}
        ListFooterComponent={
          <View className="max-w-3xl w-full mx-auto">
            <PaginationBar page={page} pageSize={pageSize} total={total} loading={loading} onChangePage={(p) => setPage(p)} />
          </View>
        }
      />

      <Modal visible={!!selectedTaxpayer} transparent animationType="slide" onRequestClose={() => setSelectedTaxpayer(null)}>
        <View className="flex-1 bg-black/75 justify-end">
          <View className="bg-white dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 rounded-t-3xl p-5 max-w-xl w-full mx-auto">
            <Text className="text-slate-900 dark:text-white text-base font-bold mb-3">Expediente fiscal</Text>
            <View className="gap-1.5 mb-5">
              <Text className="text-slate-800 dark:text-slate-200 text-xs">Nombre: {selectedTaxpayer?.full_name}</Text>
              <Text className="text-slate-800 dark:text-slate-200 text-xs font-mono">Documento: {selectedTaxpayer?.doc}</Text>
              <Text className="text-slate-700 dark:text-slate-300 text-xs">Correo: {selectedTaxpayer?.email || 'Sin cuenta auth (In situ)'}</Text>
              <Text className="text-slate-700 dark:text-slate-300 text-xs font-mono">
                Teléfono: {selectedTaxpayer?.phone_area_code}-{selectedTaxpayer?.phone_number}
              </Text>
              <Text className="text-slate-700 dark:text-slate-300 text-xs">Municipio: {selectedTaxpayer?.municipio}</Text>
              <Text className="text-slate-700 dark:text-slate-300 text-xs">Domicilio: {selectedTaxpayer?.direccion_fiscal}</Text>
              <Text className="text-sky-700 dark:text-sky-400 text-xs font-semibold">
                Saldo a favor: {formatBs(selectedTaxpayer?.credit_balance || 0)}
              </Text>
            </View>
            <ActionButton label="Cerrar" onPress={() => setSelectedTaxpayer(null)} />
          </View>
        </View>
      </Modal>

      <Modal visible={!!rejectModal} transparent animationType="slide" onRequestClose={() => setRejectModal(null)}>
        <KeyboardAvoidingView
          behavior={modalKb.behavior}
          enabled={modalKb.enabled}
          style={modalKb.style}
          className="flex-1 bg-black/75 justify-end"
        >
          <View className="bg-white dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 rounded-t-3xl p-5 max-w-md w-full mx-auto">
            <Text className="text-slate-900 dark:text-white text-base font-bold mb-1">Rechazar pago</Text>
            <Text className="text-slate-600 dark:text-slate-400 text-xs font-mono mb-3">Referencia: {rejectModal?.ref}</Text>
            <TextInput
              value={rejectReason}
              onChangeText={setRejectReason}
              multiline
              numberOfLines={3}
              placeholder="Indica el motivo del rechazo para notificar al contribuyente"
              placeholderTextColor="#64748b"
              accessibilityLabel="Motivo del rechazo"
              className="min-h-[76px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white mb-4"
            />
            <View className="flex-row gap-2">
              <View className="flex-1">
                <ActionButton label="Cancelar" variant="secondary" onPress={() => setRejectModal(null)} />
              </View>
              <View className="flex-1">
                <ActionButton label="Confirmar rechazo" variant="danger" onPress={confirmReject} />
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={!!selectedImage} transparent animationType="fade" onRequestClose={() => setSelectedImage(null)}>
        <View className="flex-1 bg-black/95 justify-center items-center p-4">
          <Pressable
            onPress={() => setSelectedImage(null)}
            accessibilityRole="button"
            accessibilityLabel="Cerrar visor de comprobante"
            className="absolute top-12 right-5 z-10 min-h-[44px] bg-slate-100 dark:bg-slate-800 px-4 rounded-xl flex-row items-center gap-1.5"
          >
            <SetaIcon name="close" size={16} color="#64748b" />
            <Text className="text-slate-900 dark:text-white font-semibold text-xs">Cerrar</Text>
          </Pressable>
          {selectedImage && (
            <SignedStorageImage
              bucket="payment_receipts"
              pathOrUrl={selectedImage}
              alt="Comprobante bancario en pantalla completa"
              accessibilityLabel="Comprobante bancario en pantalla completa"
              className="w-full h-4/6 rounded-2xl"
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}
