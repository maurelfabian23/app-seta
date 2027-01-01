// app/(contribuyente)/index.tsx
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Pressable,
  FlatList,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/src/stores/authStore';
import { useStatusBarTop } from '@/src/hooks/useStatusBarTop';
import { authService } from '@/src/services/auth';
import { reportService } from '@/src/services/reportService';
import { detailedPdfGenerator } from '@/src/utils/detailedPdfGenerator';
import { taxService } from '@/src/services/taxService';
import { obligationService } from '@/src/services/obligationService';
import { notificationService } from '@/src/services/notificationService';
import { offlineSyncService, PendingPaymentQueueItem } from '@/src/services/offlineSyncService';
import { NotificationsModal } from '@/src/components/NotificationsModal';
import { ActionButton } from '@/src/components/ActionButton';
import { SetaIcon, SetaIconName } from '@/src/components/SetaIcon';
import { showAlert } from '@/src/utils/alert';
import { formatBs, getObligationStatusMeta, getTaxStatusMeta } from '@/src/constants/theme';
import { AppNotification, Obligation } from '@/src/types';
import { ThemeToggleButton } from '@/src/components/ThemeToggleButton';
import { useAppTheme } from '@/src/stores/themeStore';

export default function ContribuyenteDashboard() {
  const router = useRouter();
  const statusBarTop = useStatusBarTop();
  const { colors } = useAppTheme();
  const queryClient = useQueryClient();
  const { profile, user, setProfile } = useAuthStore();
  const [refreshing, setRefreshing] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [notifModalVisible, setNotifModalVisible] = useState(false);

  const dashboardQueryKey = ['contribuyente-dashboard', user?.id, profile?.id] as const;

  const { data: dashboardData, refetch } = useQuery({
    queryKey: dashboardQueryKey,
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const updatedProfile = user?.id ? await authService.getUserProfile(user.id) : null;
      const taxpayerId = updatedProfile?.id || profile?.id;

      const [settings, queueItems] = await Promise.all([
        taxService.getTaxSettings(),
        taxpayerId ? offlineSyncService.getPendingPayments(taxpayerId) : Promise.resolve([]),
      ]);

      let recentObligations: Obligation[] = [];
      let pendingDebt = 0;
      let notifications: AppNotification[] = [];

      if (taxpayerId) {
        const [oblRes, totalDebtRes, notifs] = await Promise.all([
          obligationService.getObligationsPaginated({ taxpayerId, page: 1, pageSize: 5 }),
          obligationService.getTaxpayerPendingDebt(taxpayerId).catch(() => null),
          notificationService.getUserNotifications(taxpayerId),
        ]);
        recentObligations = oblRes.items || [];
        pendingDebt =
          totalDebtRes !== null
            ? totalDebtRes
            : recentObligations
                .filter((d) => ['pending', 'partial', 'expired'].includes(d.status))
                .reduce(
                  (acc, curr) =>
                    acc + Number(curr.remaining_amount ?? Math.max(0, curr.amount - curr.paid_amount)),
                  0
                );
        notifications = notifs || [];
      }

      return {
        updatedProfile,
        bcvRate: settings?.bcv_rate || 45.5,
        offlineItems: (queueItems || []) as PendingPaymentQueueItem[],
        recentObligations,
        pendingDebt,
        notifications,
      };
    },
  });

  useEffect(() => {
    if (dashboardData?.updatedProfile) {
      setProfile(dashboardData.updatedProfile);
    }
  }, [dashboardData?.updatedProfile, setProfile]);

  const bcvRate = dashboardData?.bcvRate ?? 45.5;
  const offlineItems = dashboardData?.offlineItems ?? [];
  const recentObligations = dashboardData?.recentObligations ?? [];
  const pendingDebt = dashboardData?.pendingDebt ?? 0;
  const notifications = dashboardData?.notifications ?? [];
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const onRefresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };

  const handleLogout = async () => {
    await authService.logout();
  };

  const handleDownloadPdf = async () => {
    if (!profile?.id) return;
    try {
      setGeneratingPdf(true);
      const reportData = await reportService.getTaxpayerDetailedReport(profile.id);
      await detailedPdfGenerator.exportDetailedAuditReportPdf(reportData);
    } catch (e: any) {
      showAlert('Error', e.message || 'No se pudo generar el reporte de auditoría.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleMarkRead = async (id: string) => {
    await notificationService.markNotificationAsRead(id);
    queryClient.setQueryData(dashboardQueryKey, (prev: any) =>
      prev
        ? {
            ...prev,
            notifications: (prev.notifications || []).map((n: AppNotification) =>
              n.id === id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n
            ),
          }
        : prev
    );
  };

  const handleMarkAllRead = async () => {
    if (!profile?.id) return;
    await notificationService.markAllAsRead(profile.id);
    queryClient.setQueryData(dashboardQueryKey, (prev: any) =>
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
  };

  const adminAssignedDebt = Number(profile?.assigned_debt || 0);
  const creditBalance = Number(profile?.credit_balance || 0);
  const totalDebt = pendingDebt + adminAssignedDebt;
  const totalDebtTcmmv = bcvRate > 0 ? totalDebt / bcvRate : 0;
  const statusMeta = getTaxStatusMeta(profile?.tax_status || 'deudor');
  const docFormatted =
    profile?.doc_type && profile?.doc_number
      ? `${profile.doc_type}-${profile.doc_number}`
      : 'RITEA pendiente';
  const displayName = profile?.razon_social || profile?.full_name || user?.email || 'Contribuyente';

  const quickItems: Array<{
    icon: SetaIconName;
    title: string;
    sub: string;
    route: string;
    params?: Record<string, string>;
  }> = [
    { icon: 'tag', title: 'Timbres fiscales', sub: 'TFR Aragua', route: '/(contribuyente)/crear-planilla', params: { category: 'tfr' } },
    { icon: 'scroll', title: 'Papel sellado', sub: 'Actuaciones legales', route: '/(contribuyente)/crear-planilla', params: { category: 'papel_sellado' } },
    { icon: 'layers', title: 'Minerales', sub: 'No metálicos', route: '/(contribuyente)/crear-planilla', params: { category: 'mineria' } },
    { icon: 'building', title: 'Expediente RITEA', sub: 'Domicilio y KYC', route: '/(contribuyente)/perfil-ritea' },
  ];

  const renderHeader = () => (
    <View className="max-w-3xl w-full mx-auto">
      {/* Cabecera del contribuyente */}
      <View className="flex-row items-center justify-between mb-4 pt-1">
        <View className="flex-1 mr-3">
          <Text className="text-slate-900 dark:text-white text-xl font-bold" numberOfLines={1}>
            {displayName}
          </Text>
          <View className="flex-row items-center mt-1 gap-2">
            <Text className="text-amber-700 dark:text-amber-400 text-xs font-mono font-semibold">{docFormatted}</Text>
            <Text className="text-slate-600 dark:text-slate-400 text-xs" numberOfLines={1}>
              {profile?.municipio || 'Estado Aragua'}
            </Text>
          </View>
        </View>

        <View className="flex-row items-center gap-2 shrink-0">
          <ThemeToggleButton variant="icon" tone="header" />
          <Pressable
            onPress={() => setNotifModalVisible(true)}
            accessibilityRole="button"
            accessibilityLabel={`Notificaciones, ${unreadCount} sin leer`}
            className="w-11 h-11 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 items-center justify-center relative"
            style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}
          >
            <SetaIcon name="bell" size={19} color={colors.icon} />
            {unreadCount > 0 && (
              <View className="absolute -top-1 -right-1 bg-amber-600 min-w-[18px] h-[18px] rounded-full items-center justify-center px-1 border border-slate-50 dark:border-[#0B1120]">
                <Text className="text-white text-[10px] font-bold">{unreadCount}</Text>
              </View>
            )}
          </Pressable>
        </View>
      </View>

      {/* Banda informativa de tasa y saldo a favor */}
      <View className="flex-row border-y border-slate-200 dark:border-slate-800 py-2.5 mb-4 gap-4">
        <View className="flex-1">
          <Text className="text-slate-600 dark:text-slate-400 text-xs">Tasa oficial BCV / TCMMV</Text>
          <Text className="text-slate-900 dark:text-white text-sm font-bold font-mono mt-0.5">Bs. {bcvRate.toFixed(2)}</Text>
        </View>
        {creditBalance > 0 && (
          <Pressable
            onPress={() => router.push('/(contribuyente)/mis-obligaciones' as any)}
            accessibilityRole="button"
            className="flex-1 items-end"
          >
            <Text className="text-sky-700 dark:text-sky-300 text-xs">Saldo a favor</Text>
            <Text className="text-sky-700 dark:text-sky-400 text-sm font-bold font-mono mt-0.5">{formatBs(creditBalance)}</Text>
          </Pressable>
        )}
      </View>

      {/* Aviso RITEA si está incompleto */}
      {!profile?.ritea_completed && (
        <Pressable
          onPress={() => router.push('/(contribuyente)/perfil-ritea' as any)}
          accessibilityRole="button"
          className="bg-amber-500/10 border border-amber-500/40 p-4 rounded-xl mb-4 flex-row items-center justify-between gap-3"
          style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
        >
          <SetaIcon name="alert" size={18} color="#f59e0b" />
          <View className="flex-1">
            <Text className="text-xs font-bold text-amber-700 dark:text-amber-300">Completa tu expediente RITEA</Text>
            <Text className="text-xs text-slate-700 dark:text-slate-300 mt-0.5">
              Adjunta tu RIF o cédula para verificación KYC.
            </Text>
          </View>
          <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold">Completar</Text>
        </Pressable>
      )}

      {/* Foco principal: Situación fiscal y acción primaria */}
      <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 mb-5">
        <View className="flex-row items-center justify-between mb-3">
          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold">Deuda pendiente consolidada</Text>
          <View className={`px-2.5 py-1 rounded-full border ${statusMeta.bg} ${statusMeta.border}`}>
            <Text className={`text-xs font-semibold ${statusMeta.text}`}>{statusMeta.label}</Text>
          </View>
        </View>

        <View className="flex-row items-baseline justify-between mb-4">
          <Text className="text-slate-900 dark:text-white text-3xl font-bold font-mono">{formatBs(totalDebt)}</Text>
          <Text className="text-amber-700 dark:text-amber-400 text-xs font-mono font-semibold">
            {totalDebtTcmmv.toFixed(2)} TCMMV
          </Text>
        </View>

        <ActionButton
          label="Declarar y pagar tributo"
          icon="plus"
          variant="primary"
          onPress={() => router.push('/(contribuyente)/crear-planilla' as any)}
        />

        <View className="flex-row gap-2 mt-2.5">
          <View className="flex-1">
            <ActionButton
              label="Mis obligaciones"
              icon="document"
              variant="secondary"
              compact
              onPress={() => router.push('/(contribuyente)/mis-obligaciones' as any)}
            />
          </View>
          {totalDebt > 0 && (
            <View className="flex-1">
              <ActionButton
                label="Convenio cuotas"
                icon="credit-card"
                variant="secondary"
                compact
                onPress={() =>
                  router.push({
                    pathname: '/(contribuyente)/pagar-cuotas' as any,
                    params: { amount: totalDebt },
                  })
                }
              />
            </View>
          )}
        </View>
      </View>

      {/* Trámites directos en lista limpia sin contenedores excesivos */}
      <Text className="text-slate-700 dark:text-slate-300 text-sm font-bold mb-2">Trámites frecuentes</Text>
      <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl mb-5 overflow-hidden">
        {quickItems.map((item, idx) => (
          <Pressable
            key={item.title}
            onPress={() =>
              item.params
                ? router.push({ pathname: item.route as any, params: item.params })
                : router.push(item.route as any)
            }
            accessibilityRole="button"
            className={`min-h-[56px] px-4 py-3 flex-row items-center justify-between ${
              idx < quickItems.length - 1 ? 'border-b border-slate-800' : ''
            }`}
            style={({ pressed }) => ({ backgroundColor: pressed ? '#1e293b' : 'transparent' })}
          >
            <View className="flex-row items-center gap-3 flex-1">
              <SetaIcon name={item.icon} size={18} color="#f59e0b" />
              <View className="flex-1">
                <Text className="text-slate-900 dark:text-white font-semibold text-sm">{item.title}</Text>
                <Text className="text-slate-600 dark:text-slate-400 text-xs">{item.sub}</Text>
              </View>
            </View>
            <SetaIcon name="chevron-right" size={16} color="#64748b" />
          </Pressable>
        ))}
      </View>

      {/* Carnet QR y Estado de cuenta */}
      <View className="flex-row gap-2.5 mb-6">
        <View className="flex-1">
          <ActionButton
            label="Carnet QR y pagos"
            icon="qr"
            variant="secondary"
            compact
            onPress={() => router.push('/(contribuyente)/comprobantes' as any)}
          />
        </View>
        <View className="flex-1">
          <ActionButton
            label="Estado de cuenta"
            icon="download"
            variant="secondary"
            compact
            loading={generatingPdf}
            onPress={handleDownloadPdf}
          />
        </View>
      </View>

      {/* Cola offline si existe */}
      {offlineItems.length > 0 && (
        <View className="mb-5">
          <Text className="text-amber-700 dark:text-amber-400 text-sm font-bold mb-2">
            Pagos en cola offline ({offlineItems.length})
          </Text>
          {offlineItems.map((off) => (
            <View
              key={off.local_id}
              className="py-3 px-3 border-b border-amber-500/30 bg-amber-500/5 flex-row justify-between items-center"
            >
              <View className="flex-1 mr-3">
                <Text className="text-slate-900 dark:text-white font-semibold text-xs" numberOfLines={1}>{off.concept}</Text>
                <Text className="text-slate-600 dark:text-slate-400 text-xs font-mono mt-0.5">Ref: {off.reference_number}</Text>
              </View>
              <View className="items-end">
                <Text className="text-slate-900 dark:text-white font-bold text-sm font-mono">{formatBs(off.amount)}</Text>
                <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold">Pendiente de envío</Text>
              </View>
            </View>
          ))}
        </View>
      )}

      <View className="flex-row justify-between items-center mb-2">
        <Text className="text-slate-700 dark:text-slate-300 text-sm font-bold">Obligaciones recientes</Text>
        <Pressable
          onPress={() => router.push('/(contribuyente)/mis-obligaciones' as any)}
          accessibilityRole="link"
          className="min-h-[36px] justify-center px-1"
        >
          <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold">Ver todas</Text>
        </Pressable>
      </View>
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
        data={recentObligations}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#f59e0b" />}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={
          <View className="max-w-3xl w-full mx-auto py-6 items-center border-y border-slate-200 dark:border-slate-800">
            <Text className="text-slate-600 dark:text-slate-400 text-xs">No tienes obligaciones registradas.</Text>
          </View>
        }
        renderItem={({ item: obl }) => {
          const pill = getObligationStatusMeta(obl.status);
          return (
            <Pressable
              onPress={() => router.push('/(contribuyente)/mis-obligaciones' as any)}
              accessibilityRole="button"
              className="max-w-3xl w-full mx-auto py-3.5 px-2 border-b border-slate-200 dark:border-slate-800 flex-row justify-between items-center"
              style={({ pressed }) => ({ backgroundColor: pressed ? '#111827' : 'transparent' })}
            >
              <View className="flex-1 mr-3">
                <Text className="text-slate-900 dark:text-white font-semibold text-sm" numberOfLines={1}>{obl.concept}</Text>
                <Text className="text-slate-600 dark:text-slate-400 text-xs font-mono mt-0.5">
                  {obl.planilla_code} | Vence {obl.due_date}
                </Text>
              </View>
              <View className="items-end">
                <Text className="text-slate-900 dark:text-white font-bold text-sm font-mono">{formatBs(obl.amount)}</Text>
                <View className={`px-2 py-0.5 rounded-full border mt-1 ${pill.bg} ${pill.border}`}>
                  <Text className={`text-[10px] font-semibold ${pill.text}`}>{pill.label}</Text>
                </View>
              </View>
            </Pressable>
          );
        }}
        ListFooterComponent={
          <View className="max-w-3xl w-full mx-auto mt-6">
            <ActionButton label="Cerrar sesión" icon="logout" variant="danger" onPress={handleLogout} />
          </View>
        }
      />

      <NotificationsModal
        visible={notifModalVisible}
        onClose={() => setNotifModalVisible(false)}
        notifications={notifications}
        onMarkRead={handleMarkRead}
        onMarkAllRead={handleMarkAllRead}
      />
    </View>
  );
}
