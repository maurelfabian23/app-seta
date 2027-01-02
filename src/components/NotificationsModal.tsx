// src/components/NotificationsModal.tsx
import React, { useState } from 'react';
import { View, Text, Modal, FlatList, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { AppNotification } from '@/src/types';
import { SetaIcon } from './SetaIcon';

interface NotificationsModalProps {
  visible: boolean;
  onClose: () => void;
  notifications: AppNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}

import { useAuthStore } from '@/src/stores/authStore';

const ALLOWED_ROUTE_PREFIXES_BY_ROLE: Record<string, string[]> = {
  admin: ['/(admin)'],
  fiscal: ['/(fiscal)'],
  cobrador: ['/(fiscal)'],
  contribuyente: ['/(contribuyente)'],
};

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  visible,
  onClose,
  notifications,
  onMarkRead,
  onMarkAllRead,
}) => {
  const router = useRouter();
  const role = useAuthStore((s) => s.profile?.role || 'contribuyente');
  const [tab, setTab] = useState<'unread' | 'read'>('unread');

  const unreadList = notifications.filter((n) => !n.is_read);
  const readList = notifications.filter((n) => n.is_read);
  const shownList = tab === 'unread' ? unreadList : readList;

  const isAllowedTargetRoute = (route: string): boolean => {
    const clean = route.trim();
    if (!clean.startsWith('/(') || clean.includes('..') || clean.includes('://')) {
      return false;
    }
    const allowed = ALLOWED_ROUTE_PREFIXES_BY_ROLE[role] || ['/(contribuyente)'];
    return allowed.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`));
  };

  const handleOpenTarget = (notif: AppNotification) => {
    if (!notif.is_read) {
      onMarkRead(notif.id);
    }
    onClose();
    if (notif.target_route && isAllowedTargetRoute(notif.target_route)) {
      if (notif.target_id) {
        router.push({
          pathname: notif.target_route as any,
          params: { focusId: notif.target_id },
        });
      } else {
        router.push(notif.target_route as any);
      }
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-black/75 justify-end">
        <View className="bg-white dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 rounded-t-3xl p-5 max-h-[82%] max-w-2xl w-full mx-auto">
          <View className="flex-row justify-between items-center mb-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <View className="flex-row items-center gap-2.5">
              <SetaIcon name="bell" size={18} color="#f59e0b" />
              <View>
                <Text className="text-slate-900 dark:text-white text-base font-bold">Notificaciones SETA</Text>
                <Text className="text-slate-600 dark:text-slate-400 text-xs">Historial disponible por 90 días</Text>
              </View>
            </View>
            <View className="flex-row items-center gap-2">
              {unreadList.length > 0 && (
                <Pressable
                  onPress={onMarkAllRead}
                  accessibilityRole="button"
                  className="min-h-[40px] px-3 rounded-xl justify-center"
                >
                  <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold">Marcar leídas</Text>
                </Pressable>
              )}
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Cerrar notificaciones"
                className="min-w-[40px] min-h-[40px] bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-300 dark:border-slate-700 items-center justify-center"
              >
                <SetaIcon name="close" size={16} color="#cbd5e1" />
              </Pressable>
            </View>
          </View>

          <View className="flex-row gap-2 mb-3">
            <Pressable
              onPress={() => setTab('unread')}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'unread' }}
              className={`flex-1 min-h-[42px] rounded-xl border items-center justify-center ${
                tab === 'unread'
                  ? 'bg-amber-600/20 border-amber-500'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
              }`}
            >
              <Text className={`text-xs font-semibold ${tab === 'unread' ? 'text-amber-700 dark:text-amber-300' : 'text-slate-700 dark:text-slate-300'}`}>
                Pendientes ({unreadList.length})
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setTab('read')}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === 'read' }}
              className={`flex-1 min-h-[42px] rounded-xl border items-center justify-center ${
                tab === 'read'
                  ? 'bg-amber-600/20 border-amber-500'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
              }`}
            >
              <Text className={`text-xs font-semibold ${tab === 'read' ? 'text-amber-700 dark:text-amber-300' : 'text-slate-700 dark:text-slate-300'}`}>
                Leídas ({readList.length})
              </Text>
            </Pressable>
          </View>

          <FlatList
            data={shownList}
            keyExtractor={(item) => item.id}
            ListEmptyComponent={
              <View className="py-10 items-center">
                <Text className="text-slate-600 dark:text-slate-400 text-xs">
                  {tab === 'unread'
                    ? 'No tienes notificaciones pendientes.'
                    : 'No hay notificaciones en el historial leído.'}
                </Text>
              </View>
            }
            renderItem={({ item: n }) => (
              <View
                className={`py-3.5 px-3 border-b border-slate-200 dark:border-slate-800 ${
                  n.is_read ? 'bg-transparent' : 'bg-slate-100/70 dark:bg-slate-800/40 rounded-xl mb-1.5 border border-amber-500/30'
                }`}
              >
                <Text className="text-slate-900 dark:text-white font-semibold text-sm">{n.title}</Text>
                <Text className="text-slate-700 dark:text-slate-300 text-xs mt-1 leading-5">{n.body}</Text>
                <View className="flex-row justify-between items-center mt-2.5">
                  <Text className="text-slate-600 dark:text-slate-400 text-xs font-mono">
                    {new Date(n.created_at).toLocaleString('es-VE')}
                  </Text>
                  <View className="flex-row gap-2">
                    {!n.is_read && (
                      <Pressable
                        onPress={() => onMarkRead(n.id)}
                        accessibilityRole="button"
                        className="min-h-[36px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-3 rounded-lg justify-center"
                      >
                        <Text className="text-slate-800 dark:text-slate-200 text-xs font-semibold">Marcar leída</Text>
                      </Pressable>
                    )}
                    {n.target_route && (
                      <Pressable
                        onPress={() => handleOpenTarget(n)}
                        accessibilityRole="button"
                        className="min-h-[36px] bg-amber-600 px-3 rounded-lg flex-row items-center gap-1 justify-center"
                      >
                        <Text className="text-white text-xs font-semibold">Abrir registro</Text>
                        <SetaIcon name="chevron-right" size={14} color="#ffffff" />
                      </Pressable>
                    )}
                  </View>
                </View>
              </View>
            )}
          />
        </View>
      </View>
    </Modal>
  );
};
