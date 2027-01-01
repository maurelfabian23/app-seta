// src/components/OfflineQueueModal.tsx
import React, { useCallback, useEffect, useState } from 'react';
import { Modal, View, Text, Pressable, FlatList } from 'react-native';
import { SetaIcon } from './SetaIcon';
import { ActionButton } from './ActionButton';
import {
  OfflineActionItem,
  offlineActionQueue,
  subscribeOfflineQueue,
} from '@/src/services/offlineActionQueue';
import {
  PendingPaymentQueueItem,
  offlineSyncService,
  subscribePaymentQueue,
} from '@/src/services/offlineSyncService';
import { showAlert } from '@/src/utils/alert';
import { formatBs } from '@/src/constants/theme';

interface UnifiedQueueRow {
  id: string;
  kind: 'payment' | 'action';
  title: string;
  subtitle: string;
  status: 'pending' | 'syncing' | 'failed';
  error_message?: string;
  created_at: string;
}

interface OfflineQueueModalProps {
  visible: boolean;
  onClose: () => void;
}

export const OfflineQueueModal: React.FC<OfflineQueueModalProps> = ({ visible, onClose }) => {
  const [rows, setRows] = useState<UnifiedQueueRow[]>([]);
  const [syncing, setSyncing] = useState(false);

  const loadRows = useCallback(async () => {
    const [payments, actions] = await Promise.all([
      offlineSyncService.getPendingPayments(),
      offlineActionQueue.getAll(),
    ]);

    const mappedPayments: UnifiedQueueRow[] = payments.map((p: PendingPaymentQueueItem) => ({
      id: p.local_id,
      kind: 'payment',
      title: `Pago: ${p.concept}`,
      subtitle: `${formatBs(p.amount)} | Ref ${p.reference_number}`,
      status: p.sync_status,
      error_message: p.error_message,
      created_at: p.created_at,
    }));

    const mappedActions: UnifiedQueueRow[] = actions.map((a: OfflineActionItem) => ({
      id: a.id,
      kind: 'action',
      title: a.label,
      subtitle: a.created_at.replace('T', ' ').slice(0, 16),
      status: a.status,
      error_message: a.error_message,
      created_at: a.created_at,
    }));

    const combined = [...mappedPayments, ...mappedActions].sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
    setRows(combined);
  }, []);

  useEffect(() => {
    if (!visible) return;
    loadRows();
    const unsubActions = subscribeOfflineQueue(loadRows);
    const unsubPayments = subscribePaymentQueue(loadRows);
    return () => {
      unsubActions();
      unsubPayments();
    };
  }, [visible, loadRows]);

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await offlineActionQueue.syncAllOfflineQueues();
      await loadRows();
      if (res.totalSynced > 0) {
        showAlert(
          'Sincronización completada',
          `Se sincronizaron ${res.totalSynced} operación(es) con el servidor del SETA.`
        );
      } else if (res.failedCount > 0) {
        showAlert(
          'Sincronización con observaciones',
          `${res.failedCount} operación(es) no pudieron sincronizarse. Revisa el detalle en la lista.`
        );
      } else {
        showAlert(
          'Sin cambios pendientes',
          'No hay conexión disponible o no quedan operaciones pendientes por sincronizar.'
        );
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleDiscard = (row: UnifiedQueueRow) => {
    showAlert(
      'Descartar operación local',
      `¿Deseas eliminar "${row.title}" de la cola local? Esta acción no se enviará al servidor.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Descartar',
          style: 'destructive',
          onPress: async () => {
            if (row.kind === 'payment') {
              await offlineSyncService.removeItem(row.id);
            } else {
              await offlineActionQueue.remove(row.id);
            }
            await loadRows();
          },
        },
      ]
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View className="flex-1 bg-black/75 justify-center items-center px-4 py-8">
        <View className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl overflow-hidden max-w-md w-full max-h-[80%]">
          <View className="h-[3px] w-full bg-amber-500" />

          <View className="p-4 border-b border-slate-200 dark:border-slate-800 flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-2.5 flex-1">
              <View className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 items-center justify-center">
                <SetaIcon name="sync" size={18} color="#fbbf24" />
              </View>
              <View className="flex-1">
                <Text className="text-slate-900 dark:text-white text-base font-bold">Cola de sincronización</Text>
                <Text className="text-slate-600 dark:text-slate-400 text-xs">
                  {rows.length} operación(es) guardada(s) en el dispositivo
                </Text>
              </View>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Cerrar cola de sincronización"
              className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 items-center justify-center"
            >
              <SetaIcon name="close" size={16} color="#cbd5e1" />
            </Pressable>
          </View>

          <FlatList
            data={rows}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: 16, gap: 10 }}
            ListEmptyComponent={
              <View className="py-8 items-center">
                <SetaIcon name="check" size={28} color="#10b981" />
                <Text className="text-slate-700 dark:text-slate-300 text-sm font-semibold mt-2">
                  Todo sincronizado
                </Text>
                <Text className="text-slate-600 dark:text-slate-400 text-xs text-center mt-1">
                  No tienes operaciones pendientes en el dispositivo.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const isFailed = item.status === 'failed';
              const isSyncing = item.status === 'syncing';
              return (
                <View className="bg-slate-100 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                  <View className="flex-row items-start justify-between gap-2">
                    <View className="flex-1 min-w-0">
                      <Text className="text-slate-900 dark:text-white text-sm font-semibold" numberOfLines={2}>
                        {item.title}
                      </Text>
                      <Text className="text-slate-600 dark:text-slate-400 text-xs font-mono mt-0.5" numberOfLines={1}>
                        {item.subtitle}
                      </Text>
                    </View>
                    <View
                      className={`px-2 py-1 rounded-lg border ${
                        isFailed
                          ? 'bg-red-500/15 border-red-500/40'
                          : isSyncing
                          ? 'bg-sky-500/15 border-sky-500/40'
                          : 'bg-amber-500/15 border-amber-500/40'
                      }`}
                    >
                      <Text
                        className={`text-xs font-semibold ${
                          isFailed
                            ? 'text-red-700 dark:text-red-300'
                            : isSyncing
                            ? 'text-sky-700 dark:text-sky-300'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {isFailed ? 'Error' : isSyncing ? 'Enviando' : 'Pendiente'}
                      </Text>
                    </View>
                  </View>

                  {item.error_message ? (
                    <Text className="text-red-700 dark:text-red-300 text-xs mt-2 leading-4">
                      {item.error_message}
                    </Text>
                  ) : null}

                  <View className="mt-2.5 flex-row justify-end">
                    <Pressable
                      onPress={() => handleDiscard(item)}
                      accessibilityRole="button"
                      className="min-h-[36px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 justify-center"
                    >
                      <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold">Descartar</Text>
                    </Pressable>
                  </View>
                </View>
              );
            }}
          />

          <View className="p-4 border-t border-slate-200 dark:border-slate-800 flex-row gap-2.5">
            <View className="flex-1">
              <ActionButton label="Cerrar" variant="secondary" compact onPress={onClose} />
            </View>
            {rows.length > 0 && (
              <View className="flex-1">
                <ActionButton
                  label="Sincronizar"
                  icon="sync"
                  variant="primary"
                  compact
                  loading={syncing}
                  onPress={handleSyncNow}
                />
              </View>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
};
