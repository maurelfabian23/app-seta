// app/(admin)/index.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  Pressable,
  FlatList,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { authService } from '@/src/services/auth';
import { adminService } from '@/src/services/adminService';
import { taxService } from '@/src/services/taxService';
import { notificationService } from '@/src/services/notificationService';
import { useAuthStore } from '@/src/stores/authStore';
import { useStatusBarTop } from '@/src/hooks/useStatusBarTop';
import { PaginationBar } from '@/src/components/PaginationBar';
import { NotificationsModal } from '@/src/components/NotificationsModal';
import { SelectPicker } from '@/src/components/SelectPicker';
import { ActionButton } from '@/src/components/ActionButton';
import { SetaIcon, SetaIconName } from '@/src/components/SetaIcon';
import { ThemeToggleButton } from '@/src/components/ThemeToggleButton';
import { useAppTheme } from '@/src/stores/themeStore';
import {
  MUNICIPIOS_ARAGUA,
  TAX_CATEGORIES,
  formatBs,
  getCategoryLabel,
  getTaxStatusMeta,
} from '@/src/constants/theme';
import { AppNotification } from '@/src/types';

const MUNICIPIO_FILTER_OPTIONS = [
  { value: 'all', label: 'Todos los municipios de Aragua' },
  ...MUNICIPIOS_ARAGUA.map((m) => ({ value: m, label: m })),
];

export default function AdminHomeScreen() {
  const router = useRouter();
  const statusBarTop = useStatusBarTop();
  const { colors } = useAppTheme();
  const queryClient = useQueryClient();
  const { profile } = useAuthStore();
  const [refreshing, setRefreshing] = useState(false);

  const [filterMunicipio, setFilterMunicipio] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [rankPage, setRankPage] = useState(1);

  const [notifOpen, setNotifOpen] = useState(false);

  const adminDashKey = ['admin-dashboard', profile?.id] as const;

  const { data: dashData, isLoading: loading, refetch: refetchDash } = useQuery({
    queryKey: adminDashKey,
    enabled: Boolean(profile?.id),
    queryFn: async () => {
      const [s, settings, notifs] = await Promise.all([
        adminService.getDashboardStats(),
        taxService.getTaxSettings(),
        profile?.id ? notificationService.getUserNotifications(profile.id) : Promise.resolve([]),
      ]);
      return {
        stats: s,
        bcvRate: settings?.bcv_rate || 45.5,
        notifications: (notifs || []) as AppNotification[],
      };
    },
  });

  const { data: rankRes, isLoading: rankLoading, refetch: refetchRanking } = useQuery({
    queryKey: ['admin-debtor-ranking', filterMunicipio, filterCategory, filterStatus, rankPage],
    enabled: Boolean(profile?.id),
    queryFn: () =>
      adminService.getDebtorRanking({
        municipio: filterMunicipio,
        category: filterCategory,
        status: filterStatus,
        page: rankPage,
        pageSize: 5,
      }),
  });

  const stats = dashData?.stats ?? { pendingPayments: 0, totalUsers: 0, expiredObligations: 0, totalApprovedBs: 0 };
  const bcvRate = dashData?.bcvRate ?? 45.5;
  const notifications = dashData?.notifications ?? [];
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const rankItems = rankRes?.items ?? [];
  const rankTotal = rankRes?.total ?? 0;

  const modules: Array<{ icon: SetaIconName; title: string; sub: string; route: string }> = [
    { icon: 'credit-card', title: 'Gestión de pagos', sub: `${stats.pendingPayments} pendiente(s) y créditos`, route: '/(admin)/pagos' },
    { icon: 'document', title: 'Obligaciones tributarias', sub: `${stats.expiredObligations} vencida(s), emisión y mora`, route: '/(admin)/obligaciones' },
    { icon: 'users', title: 'Contribuyentes', sub: 'Registro in situ, KYC y resumen', route: '/(admin)/usuarios' },
    { icon: 'scale', title: 'Conceptos y tasa BCV', sub: 'Fórmulas multi-variable e historial', route: '/(admin)/tarifas' },
    { icon: 'shield', title: 'Recaudadores', sub: 'Activar y registrar fiscales', route: '/(admin)/recaudadores' },
    { icon: 'search', title: 'Auditoría del sistema', sub: 'Historial paginado con cédulas', route: '/(admin)/auditoria' },
    { icon: 'chart', title: 'Reportes', sub: 'Exportar PDF y Excel (.xlsx)', route: '/(admin)/reportes' },
    { icon: 'settings', title: 'Mi perfil administrador', sub: 'Datos personales y contraseña', route: '/(admin)/perfil' },
  ];

  const statusChips = [
    { key: 'all', label: 'Todos' },
    { key: 'deudor', label: 'Deudor' },
    { key: 'expired', label: 'Con vencidas' },
    { key: 'sancionado', label: 'Sancionado' },
  ];

  const renderHeader = () => (
    <View className="max-w-3xl w-full mx-auto">
      <View className="flex-row justify-between items-center mb-4 pt-1">
        <View className="flex-1 mr-3">
          <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold">Administración central SETA</Text>
          <Text className="text-slate-900 dark:text-white text-xl font-bold mt-0.5" numberOfLines={1}>
            {profile?.full_name || 'Administrador'}
          </Text>
        </View>
        <View className="flex-row items-center gap-2 shrink-0">
          <ThemeToggleButton variant="icon" tone="header" />
          <Pressable
            onPress={() => setNotifOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Notificaciones, ${unreadCount} sin leer`}
            className="w-11 h-11 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 items-center justify-center relative"
            style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}
          >
            <SetaIcon name="bell" size={19} color={colors.icon} />
            {unreadCount > 0 && (
              <View className="absolute -top-1 -right-1 bg-amber-600 min-w-[18px] h-[18px] rounded-full items-center justify-center px-1">
                <Text className="text-white text-[10px] font-bold">{unreadCount}</Text>
              </View>
            )}
          </Pressable>
        </View>
      </View>

      {/* Resumen de recaudación: el punto brillante de la pantalla */}
      <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 mb-5">
        <View className="flex-row justify-between items-center mb-1">
          <Text className="text-slate-600 dark:text-slate-400 text-xs font-semibold">Recaudación conciliada total</Text>
          <Text className="text-amber-700 dark:text-amber-400 text-xs font-mono font-semibold">
            BCV Bs. {bcvRate.toFixed(4)}
          </Text>
        </View>
        {loading ? (
          <ActivityIndicator size="small" color="#f59e0b" className="my-2 self-start" />
        ) : (
          <Text className="text-slate-900 dark:text-white text-3xl font-bold font-mono mt-1">
            {formatBs(stats.totalApprovedBs)}
          </Text>
        )}

        <View className="flex-row border-t border-slate-200 dark:border-slate-800 mt-4 pt-3 justify-between">
          <View>
            <Text className="text-amber-700 dark:text-amber-400 font-bold font-mono text-base">{stats.pendingPayments}</Text>
            <Text className="text-slate-600 dark:text-slate-400 text-xs">Pagos pendientes</Text>
          </View>
          <View>
            <Text className="text-rose-400 font-bold font-mono text-base">{stats.expiredObligations}</Text>
            <Text className="text-slate-600 dark:text-slate-400 text-xs">Vencidas</Text>
          </View>
          <View className="items-end">
            <Text className="text-slate-900 dark:text-white font-bold font-mono text-base">{stats.totalUsers}</Text>
            <Text className="text-slate-600 dark:text-slate-400 text-xs">Cuentas</Text>
          </View>
        </View>
      </View>

      {/* Módulos en lista institucional limpia */}
      <Text className="text-slate-700 dark:text-slate-300 text-sm font-bold mb-2">Módulos de gestión</Text>
      <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl mb-6 overflow-hidden">
        {modules.map((m, idx) => (
          <Pressable
            key={m.route}
            onPress={() => router.push(m.route as any)}
            accessibilityRole="button"
            className={`min-h-[56px] px-4 py-3 flex-row items-center justify-between ${
              idx < modules.length - 1 ? 'border-b border-slate-800' : ''
            }`}
            style={({ pressed }) => ({ backgroundColor: pressed ? '#1e293b' : 'transparent' })}
          >
            <View className="flex-row items-center gap-3 flex-1">
              <SetaIcon name={m.icon} size={18} color="#f59e0b" />
              <View className="flex-1">
                <Text className="text-slate-900 dark:text-white font-semibold text-sm">{m.title}</Text>
                <Text className="text-slate-600 dark:text-slate-400 text-xs" numberOfLines={1}>{m.sub}</Text>
              </View>
            </View>
            <SetaIcon name="chevron-right" size={16} color="#64748b" />
          </Pressable>
        ))}
      </View>

      {/* Cabecera y Filtro Triple del Ranking de Deudores */}
      <Text className="text-slate-900 dark:text-white text-base font-bold mb-1">Ranking de deudores</Text>
      <Text className="text-slate-600 dark:text-slate-400 text-xs mb-3">
        Filtra por municipio, categoría de deuda y estatus simultáneamente.
      </Text>

      <SelectPicker
        label="Municipio"
        value={filterMunicipio}
        options={MUNICIPIO_FILTER_OPTIONS}
        onChange={(val) => {
          setFilterMunicipio(val);
          setRankPage(1);
        }}
        searchPlaceholder="Buscar cualquiera de los 18 municipios..."
      />

      <Text className="text-slate-600 dark:text-slate-400 text-xs font-semibold mb-1">Categoría de deuda</Text>
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        data={TAX_CATEGORIES}
        keyExtractor={(c) => c.key}
        contentContainerStyle={{ gap: 6, paddingBottom: 10 }}
        ListHeaderComponent={
          <Pressable
            onPress={() => {
              setFilterCategory('all');
              setRankPage(1);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: filterCategory === 'all' }}
            className={`min-h-[36px] px-3 rounded-lg border justify-center ${
              filterCategory === 'all' ? 'bg-amber-600 border-amber-500' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}
          >
            <Text className={`text-xs font-semibold ${filterCategory === 'all' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Todas</Text>
          </Pressable>
        }
        renderItem={({ item: c }) => (
          <Pressable
            onPress={() => {
              setFilterCategory(c.key);
              setRankPage(1);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: filterCategory === c.key }}
            className={`min-h-[36px] px-3 rounded-lg border justify-center ${
              filterCategory === c.key ? 'bg-amber-600 border-amber-500' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}
          >
            <Text className={`text-xs font-semibold ${filterCategory === c.key ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>{c.label}</Text>
          </Pressable>
        )}
      />

      <Text className="text-slate-600 dark:text-slate-400 text-xs font-semibold mb-1">Estatus</Text>
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        data={statusChips}
        keyExtractor={(s) => s.key}
        contentContainerStyle={{ gap: 6, paddingBottom: 12 }}
        renderItem={({ item: s }) => (
          <Pressable
            onPress={() => {
              setFilterStatus(s.key);
              setRankPage(1);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: filterStatus === s.key }}
            className={`min-h-[36px] px-3 rounded-lg border justify-center ${
              filterStatus === s.key ? 'bg-amber-600 border-amber-500' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}
          >
            <Text className={`text-xs font-semibold ${filterStatus === s.key ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>{s.label}</Text>
          </Pressable>
        )}
      />

      {rankLoading && <ActivityIndicator color="#f59e0b" className="my-5" />}
    </View>
  );

  return (
    <View className="flex-1 bg-slate-50 dark:bg-[#0B1120]" style={{ paddingTop: statusBarTop }}>
      <View className="h-[2px] w-full flex-row">
        <View className="flex-1 bg-amber-500" />
        <View className="flex-1 bg-red-700" />
        <View className="flex-1 bg-blue-700" />
      </View>

      <FlatList
        data={rankItems}
        keyExtractor={(d) => d.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await Promise.all([refetchDash(), refetchRanking()]);
              setRefreshing(false);
            }}
            tintColor="#f59e0b"
          />
        }
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={
          !rankLoading ? (
            <View className="max-w-3xl w-full mx-auto py-6 items-center border-y border-slate-200 dark:border-slate-800">
              <Text className="text-slate-600 dark:text-slate-400 text-xs">
                No hay deudores para esta combinación de filtros.
              </Text>
            </View>
          ) : undefined
        }
        renderItem={({ item: d, index }) => {
          const meta = getTaxStatusMeta(d.tax_status);
          return (
            <View className="max-w-3xl w-full mx-auto py-3.5 px-3 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/50">
              <View className="flex-row justify-between items-start">
                <View className="flex-1 mr-2">
                  <Text className="text-slate-900 dark:text-white font-semibold text-sm">
                    #{(rankPage - 1) * 5 + index + 1} {d.full_name}
                  </Text>
                  <Text className="text-slate-600 dark:text-slate-400 text-xs font-mono mt-0.5">
                    {d.doc} | {d.municipio}
                  </Text>
                </View>
                <Text className="text-rose-400 font-bold font-mono text-sm">
                  {formatBs(d.total_debt)}
                </Text>
              </View>

              <View className="flex-row flex-wrap gap-1.5 mt-2 items-center">
                <View className={`px-2 py-0.5 rounded-full border ${meta.bg} ${meta.border}`}>
                  <Text className={`text-[10px] font-semibold ${meta.text}`}>{meta.label}</Text>
                </View>
                {d.categories.map((cat) => (
                  <View key={cat} className="bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full border border-slate-300 dark:border-slate-700">
                    <Text className="text-slate-700 dark:text-slate-300 text-[10px] font-semibold">{getCategoryLabel(cat)}</Text>
                  </View>
                ))}
                {d.expired_count > 0 && (
                  <Text className="text-rose-400 text-xs font-semibold">
                    {d.expired_count} vencida(s)
                  </Text>
                )}
              </View>
            </View>
          );
        }}
        ListFooterComponent={
          <View className="max-w-3xl w-full mx-auto">
            <PaginationBar
              page={rankPage}
              pageSize={5}
              total={rankTotal}
              loading={rankLoading}
              onChangePage={(p) => setRankPage(p)}
            />
            <View className="mt-4">
              <ActionButton
                label="Cerrar sesión de administrador"
                icon="logout"
                variant="danger"
                onPress={() => authService.logout()}
              />
            </View>
          </View>
        }
      />

      <NotificationsModal
        visible={notifOpen}
        onClose={() => setNotifOpen(false)}
        notifications={notifications}
        onMarkRead={async (id) => {
          await notificationService.markNotificationAsRead(id);
          queryClient.setQueryData(adminDashKey, (prev: any) =>
            prev
              ? {
                  ...prev,
                  notifications: (prev.notifications || []).map((n: AppNotification) =>
                    n.id === id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n
                  ),
                }
              : prev
          );
        }}
        onMarkAllRead={async () => {
          if (!profile?.id) return;
          await notificationService.markAllAsRead(profile.id);
          queryClient.setQueryData(adminDashKey, (prev: any) =>
            prev
              ? {
                  ...prev,
                  notifications: (prev.notifications || []).map((n: AppNotification) => ({
                    ...n,
                    is_read: true,
                    read_at: n.read_at || new Date().toISOString(),
                  })),
                }
              : prev
          );
        }}
      />
    </View>
  );
}
