// src/services/notificationService.ts
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { supabase } from './supabase';
import { AppNotification, NotificationType } from '../types';

if (Platform.OS !== 'web') {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
  } catch (err) {
    console.warn('Aviso inicializando Notifications handler:', err);
  }
}

export const notificationService = {
  registerForPushNotificationsAsync: async (taxpayerId: string): Promise<string | null> => {
    // En Expo Go Android (SDK 53+), los canales/push remotos no están soportados sin development build
    if (Platform.OS === 'web' || !Device.isDevice || Constants.appOwnership === 'expo') {
      return null;
    }

    try {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') return null;

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('seta_alerts', {
          name: 'Alertas Tributarias SETA',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#f59e0b',
        });
      }

      const projectId =
        Constants?.expoConfig?.extra?.eas?.projectId ||
        Constants?.easConfig?.projectId ||
        undefined;

      const tokenData = await Notifications.getExpoPushTokenAsync(
        projectId ? { projectId } : undefined
      );
      const pushToken = tokenData.data;

      if (pushToken && taxpayerId) {
        await supabase
          .from('taxpayers')
          .update({ expo_push_token: pushToken, updated_at: new Date().toISOString() })
          .eq('id', taxpayerId);
      }
      return pushToken;
    } catch (error) {
      console.warn('Error registrando push token:', error);
      return null;
    }
  },

  sendNotificationToUser: async (
    taxpayerId: string,
    title: string,
    body: string,
    type: NotificationType = 'general',
    targetRoute?: string,
    targetId?: string,
    metadata: Record<string, any> = {}
  ): Promise<boolean> => {
    try {
      await supabase.from('notifications').insert({
        user_id: taxpayerId,
        title,
        body,
        type,
        is_read: false,
        target_route: targetRoute || null,
        target_id: targetId || null,
        metadata,
      });
      return true;
    } catch (err) {
      console.warn('Error enviando notificación:', err);
      return false;
    }
  },

  /** Obtiene notificaciones vigentes (no vencidas — retención 90 días) */
  getUserNotifications: async (taxpayerId: string): Promise<AppNotification[]> => {
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', taxpayerId)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(40);

      if (error) throw error;
      return (data || []) as AppNotification[];
    } catch (err) {
      console.warn('Error obteniendo notificaciones:', err);
      return [];
    }
  },

  markNotificationAsRead: async (notificationId: string): Promise<void> => {
    const { isDeviceOnline, isNetworkError, offlineActionQueue } = await import('./offlineActionQueue');
    if (!(await isDeviceOnline())) {
      await offlineActionQueue.enqueue('mark_notification_read', 'Marcar notificación leída', { notificationId });
      return;
    }
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq('id', notificationId);
      if (error && isNetworkError(error)) {
        await offlineActionQueue.enqueue('mark_notification_read', 'Marcar notificación leída', { notificationId });
      }
    } catch (err) {
      if (isNetworkError(err)) {
        await offlineActionQueue.enqueue('mark_notification_read', 'Marcar notificación leída', { notificationId });
      } else {
        console.warn('Error marcando notificación como leída:', err);
      }
    }
  },

  markAllAsRead: async (taxpayerId: string): Promise<void> => {
    const { isDeviceOnline, isNetworkError, offlineActionQueue } = await import('./offlineActionQueue');
    if (!(await isDeviceOnline())) {
      await offlineActionQueue.enqueue('mark_all_notifications_read', 'Marcar notificaciones leídas', { taxpayerId });
      return;
    }
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq('user_id', taxpayerId)
        .eq('is_read', false);
      if (error && isNetworkError(error)) {
        await offlineActionQueue.enqueue('mark_all_notifications_read', 'Marcar notificaciones leídas', { taxpayerId });
      }
    } catch (err) {
      if (isNetworkError(err)) {
        await offlineActionQueue.enqueue('mark_all_notifications_read', 'Marcar notificaciones leídas', { taxpayerId });
      } else {
        console.warn('Error marcando todas como leídas:', err);
      }
    }
  },
};
