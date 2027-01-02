// app/(admin)/auditoria.tsx
import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  ActivityIndicator,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { ScreenHeader } from '@/src/components/ScreenHeader';
import { PaginationBar } from '@/src/components/PaginationBar';
import { ActionButton } from '@/src/components/ActionButton';
import { SetaIcon } from '@/src/components/SetaIcon';
import { adminService } from '@/src/services/adminService';
import { showAlert } from '@/src/utils/alert';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';
import { AuditLogEntry } from '@/src/types';

const TABLES = ['all', 'taxpayers', 'obligations', 'payments', 'taxpayer_credits', 'tax_catalog', 'tax_settings'];
const ACTIONS = ['all', 'INSERT', 'UPDATE', 'DELETE'];

function formatReadableValue(val: any): string {
  if (val === null || val === undefined || val === '') return 'Sin valor';
  if (typeof val === 'boolean') return val ? 'Sí' : 'No';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

export default function AdminAuditoriaScreen() {
  const kb = useKeyboardAvoidance();
  const [page, setPage] = useState(1);
  const [tableFilter, setTableFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);
  const pageSize = 12;

  const { data: logsRes, isLoading: loading, refetch } = useQuery({
    queryKey: ['admin-auditoria', tableFilter, actionFilter, appliedSearch, page],
    queryFn: () =>
      adminService.getAuditLogsEnriched({
        tableName: tableFilter,
        action: actionFilter,
        search: appliedSearch,
        page,
        pageSize,
      }),
  });

  const logs = logsRes?.items || [];
  const total = logsRes?.total || 0;

  const loadLogs = useCallback(
    (targetPage = page) => {
      const nextSearch = search.trim();
      const sameParams = targetPage === page && nextSearch === appliedSearch;
      setAppliedSearch(nextSearch);
      setPage(targetPage);
      if (sameParams) refetch();
    },
    [search, page, appliedSearch, refetch]
  );

  useEffect(() => {
    setPage(1);
  }, [tableFilter, actionFilter]);

  const diffKeys = selected
    ? Array.from(new Set([...Object.keys(selected.old_data || {}), ...Object.keys(selected.new_data || {})])).filter(
        (k) => k !== 'id' && k !== 'updated_at' && k !== 'created_at'
      )
    : [];

  return (
    <KeyboardAvoidingView
      behavior={kb.behavior}
      enabled={kb.enabled}
      style={kb.style}
      className="flex-1 bg-slate-50 dark:bg-[#0B1120]"
    >
      <ScreenHeader
        title="Auditoría del sistema"
        subtitle="Historial paginado con cédula y datos resueltos"
        fallbackRoute="/(admin)"
      />

      <FlatList
        data={logs}
        keyExtractor={(log) => log.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        ListHeaderComponent={
          <View className="max-w-3xl w-full mx-auto mb-3">
            <View className="flex-row gap-2 mb-3">
              <TextInput
                value={search}
                onChangeText={setSearch}
                onSubmitEditing={() => loadLogs(1)}
                placeholder="Buscar actor, cédula, RIF o tabla"
                placeholderTextColor="#64748b"
                accessibilityLabel="Buscar en auditoría"
                className="flex-1 min-h-[44px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 text-sm text-slate-900 dark:text-white"
              />
              <ActionButton label="Buscar" compact onPress={() => loadLogs(1)} />
            </View>

            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={TABLES}
              keyExtractor={(t) => t}
              contentContainerStyle={{ gap: 6, paddingBottom: 8 }}
              renderItem={({ item: t }) => (
                <Pressable
                  onPress={() => { setTableFilter(t); setPage(1); }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: tableFilter === t }}
                  className={`min-h-[36px] px-3 rounded-xl border justify-center ${
                    tableFilter === t ? 'bg-amber-600 border-amber-500' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <Text className={`text-xs font-semibold ${tableFilter === t ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>
                    {t === 'all' ? 'Todas las tablas' : t}
                  </Text>
                </Pressable>
              )}
            />

            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={ACTIONS}
              keyExtractor={(a) => a}
              contentContainerStyle={{ gap: 6, paddingBottom: 8 }}
              renderItem={({ item: a }) => (
                <Pressable
                  onPress={() => { setActionFilter(a); setPage(1); }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: actionFilter === a }}
                  className={`min-h-[36px] px-3 rounded-xl border justify-center ${
                    actionFilter === a ? 'bg-sky-600 border-sky-500' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <Text className={`text-xs font-semibold ${actionFilter === a ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>
                    {a === 'all' ? 'Todas las acciones' : a}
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
              <Text className="text-slate-600 dark:text-slate-400 text-xs">No hay eventos de auditoría para estos filtros.</Text>
            </View>
          ) : undefined
        }
        renderItem={({ item: log }) => (
          <Pressable
            onPress={() => setSelected(log)}
            accessibilityRole="button"
            className="max-w-3xl w-full mx-auto py-3.5 px-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50"
            style={({ pressed }) => ({ opacity: pressed ? 0.82 : 1 })}
          >
            <View className="flex-row justify-between items-start mb-1">
              <View className="flex-1 mr-2">
                <Text className="text-slate-900 dark:text-white font-semibold text-sm">{log.actor_name}</Text>
                <Text className="text-amber-700 dark:text-amber-400 font-mono text-xs mt-0.5">
                  ID {log.actor_doc} | {log.table_name}
                </Text>
              </View>
              <View
                className={`px-2 py-0.5 rounded-full border ${
                  log.action === 'INSERT'
                    ? 'bg-emerald-500/15 border-emerald-500/40'
                    : log.action === 'DELETE'
                    ? 'bg-red-500/15 border-red-500/40'
                    : 'bg-sky-500/15 border-sky-500/40'
                }`}
              >
                <Text className="text-slate-900 dark:text-white text-[10px] font-semibold">{log.action}</Text>
              </View>
            </View>
            <View className="flex-row justify-between items-center mt-1">
              <Text className="text-slate-600 dark:text-slate-400 text-xs font-mono">
                {new Date(log.created_at).toLocaleString('es-VE')}
              </Text>
              <View className="flex-row items-center gap-1">
                <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold">Comparar cambios</Text>
                <SetaIcon name="chevron-right" size={14} color="#f59e0b" />
              </View>
            </View>
          </Pressable>
        )}
        ListFooterComponent={
          <View className="max-w-3xl w-full mx-auto">
            <PaginationBar page={page} pageSize={pageSize} total={total} loading={loading} onChangePage={(p) => loadLogs(p)} />
          </View>
        }
      />

      <Modal visible={!!selected} transparent animationType="slide" onRequestClose={() => setSelected(null)}>
        <View className="flex-1 bg-black/75 justify-end">
          <View className="bg-white dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 rounded-t-3xl p-5 max-h-[88%] max-w-2xl w-full mx-auto">
            <View className="flex-row justify-between items-center mb-3 pb-2 border-b border-slate-200 dark:border-slate-800">
              <View className="flex-1 mr-2">
                <Text className="text-slate-900 dark:text-white text-base font-bold">Detalle de operación ({selected?.action})</Text>
                <Text className="text-amber-700 dark:text-amber-400 text-xs font-mono">
                  Actor: {selected?.actor_name} ({selected?.actor_doc})
                </Text>
              </View>
              <Pressable
                onPress={() => setSelected(null)}
                accessibilityRole="button"
                accessibilityLabel="Cerrar detalle de auditoría"
                className="min-w-[40px] min-h-[40px] items-center justify-center"
              >
                <SetaIcon name="close" size={18} color="#94a3b8" />
              </Pressable>
            </View>

            <FlatList
              data={diffKeys}
              keyExtractor={(k) => k}
              renderItem={({ item: key }) => {
                const oldVal = selected?.old_data?.[key];
                const newVal = selected?.new_data?.[key];
                const changed = JSON.stringify(oldVal) !== JSON.stringify(newVal);
                return (
                  <View
                    className={`p-3 rounded-xl border mb-2 ${
                      changed ? 'bg-amber-500/10 border-amber-500/40' : 'bg-slate-100 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <Text className="text-amber-700 dark:text-amber-300 text-xs font-semibold mb-1">
                      {key.replace(/_/g, ' ')} {changed ? '(modificado)' : ''}
                    </Text>
                    <View className="flex-row gap-3">
                      <View className="flex-1">
                        <Text className="text-slate-600 dark:text-slate-400 text-[10px] font-semibold">Antes</Text>
                        <Text className="text-slate-700 dark:text-slate-300 text-xs mt-0.5">{formatReadableValue(oldVal)}</Text>
                      </View>
                      <View className="flex-1">
                        <Text className="text-slate-600 dark:text-slate-400 text-[10px] font-semibold">Después</Text>
                        <Text className="text-slate-900 dark:text-white font-semibold text-xs mt-0.5">{formatReadableValue(newVal)}</Text>
                      </View>
                    </View>
                  </View>
                );
              }}
            />
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}
