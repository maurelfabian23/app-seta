// src/services/auth.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { supabase } from '@/src/services/supabase';
import { clearQueryCache } from '@/src/lib/queryClient';
import { DocType, UserProfile, UserRole } from '@/src/types';
import { isDeviceOnline, isNetworkError, offlineActionQueue } from './offlineActionQueue';

const CACHED_PROFILE_KEY = '@seta_cached_profile_v2';

export interface RegisterParams {
  doc_type: DocType;
  doc_number: string;
  name: string;
  phone_area_code: string;
  phone_number: string;
  municipio: string;
  direccion_fiscal: string;
  email: string;
  password: string;
}

export const authService = {
  async saveCachedProfile(profile: UserProfile | null) {
    try {
      if (!profile) {
        await AsyncStorage.removeItem(CACHED_PROFILE_KEY);
      } else {
        await AsyncStorage.setItem(CACHED_PROFILE_KEY, JSON.stringify(profile));
      }
    } catch (_) {}
  },

  async getCachedProfile(authUserId?: string): Promise<UserProfile | null> {
    try {
      const raw = await AsyncStorage.getItem(CACHED_PROFILE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as UserProfile;
      if (authUserId && parsed.auth_user_id && parsed.auth_user_id !== authUserId) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  },

  /** Obtiene el perfil desde public.taxpayers por auth_user_id, con fallback offline al caché local */
  async getUserProfile(authUserId: string): Promise<UserProfile | null> {
    try {
      const { data, error } = await supabase
        .from('taxpayers')
        .select('*')
        .eq('auth_user_id', authUserId)
        .maybeSingle();

      if (!error && data) {
        const profile: UserProfile = {
          ...(data as UserProfile),
          name: (data as any).full_name,
          credit_balance: Number((data as any).credit_balance) || 0,
          assigned_debt: Number((data as any).assigned_debt) || 0,
        };
        await authService.saveCachedProfile(profile);
        return profile;
      }
    } catch (err) {
      console.warn('[Auth] Sin red obteniendo perfil, usando caché local:', err);
    }

    // Fallback offline-first seguro (nunca eleva privilegios desde user_metadata)
    return authService.getCachedProfile(authUserId);
  },

  /** Verifica disponibilidad de correo y documento antes de registrar (previene falsos éxitos) */
  async checkAvailability(email: string, docType: DocType, docNumber: string) {
    const { data, error } = await supabase.rpc('check_registration_availability', {
      p_email: email.trim().toLowerCase(),
      p_doc_type: docType,
      p_doc_number: docNumber.replace(/[^0-9]/g, ''),
    });
    if (error) throw new Error(error.message || 'No se pudo verificar disponibilidad.');
    return data as {
      email_taken: boolean;
      doc_taken: boolean;
      can_link_insitu: boolean;
      available: boolean;
    };
  },

  /** Inicia sesión con RIF, Cédula o Correo Electrónico */
  async login(identifier: string, password: string) {
    const trimmedId = identifier.trim();
    let targetEmail = trimmedId.toLowerCase();

    if (!trimmedId.includes('@')) {
      const { data: resolvedEmail, error: rpcError } = await supabase.rpc('get_email_by_identifier', {
        p_identifier: trimmedId,
      });

      if (rpcError) {
        throw new Error('Error al verificar las credenciales fiscales.');
      }
      if (!resolvedEmail) {
        throw new Error('No se encontró un usuario activo registrado con ese RIF o Cédula.');
      }
      targetEmail = (resolvedEmail as string).toLowerCase();
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: targetEmail,
      password: password.trim(),
    });

    if (error) throw error;

    let profile: UserProfile | null = null;
    if (data.user) {
      profile = await authService.getUserProfile(data.user.id);
      if (profile && !profile.is_active) {
        await supabase.auth.signOut();
        throw new Error('Tu cuenta se encuentra desactivada por la Administración SETA.');
      }
    }

    return {
      ...data,
      profile,
      role: (profile?.role || 'contribuyente') as UserRole,
    };
  },

  /** Registra un nuevo contribuyente validando duplicados reales */
  async register(params: RegisterParams) {
    const cleanEmail = params.email.trim().toLowerCase();
    const cleanDoc = params.doc_number.replace(/[^0-9]/g, '');

    const availability = await authService.checkAvailability(cleanEmail, params.doc_type, cleanDoc);
    if (availability.email_taken) {
      throw new Error('Este correo electrónico ya está registrado en el sistema. Inicia sesión o usa otro correo.');
    }
    if (availability.doc_taken) {
      throw new Error(`Ya existe una cuenta registrada con el documento ${params.doc_type}-${cleanDoc}.`);
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: params.password.trim(),
      options: {
        data: {
          doc_type: params.doc_type,
          doc_number: cleanDoc,
          full_name: params.name.trim(),
          name: params.name.trim(),
          phone_area_code: params.phone_area_code,
          phone_number: params.phone_number.replace(/[^0-9]/g, ''),
          municipio: params.municipio,
          direccion_fiscal: params.direccion_fiscal.trim(),
        },
      },
    });

    if (error) {
      if (error.message.toLowerCase().includes('already')) {
        throw new Error('Este correo electrónico ya está registrado en el sistema.');
      }
      throw error;
    }

    // Protección contra respuestas ofuscadas de Supabase cuando el email ya existe
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('El correo electrónico ya posee una cuenta registrada en el sistema.');
    }

    return { ...data, linkedInsitu: availability.can_link_insitu };
  },

  /** Registra un recaudador/fiscal sin cerrar la sesión del Admin */
  async createCollectorAccount(params: {
    doc_type: DocType;
    doc_number: string;
    full_name: string;
    phone_area_code: string;
    phone_number: string;
    municipio: string;
    direccion_fiscal: string;
    email: string;
    password: string;
    role: 'fiscal' | 'cobrador';
    badge_number?: string;
  }) {
    const cleanEmail = params.email.trim().toLowerCase();
    const availability = await authService.checkAvailability(cleanEmail, params.doc_type, params.doc_number);
    if (!availability.available) {
      throw new Error(
        availability.email_taken
          ? 'El correo ya está registrado.'
          : `El documento ${params.doc_type}-${params.doc_number} ya pertenece a otra cuenta.`
      );
    }

    const url = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
    const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';
    const ephemeralClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await ephemeralClient.auth.signUp({
      email: cleanEmail,
      password: params.password.trim(),
      options: {
        data: {
          doc_type: params.doc_type,
          doc_number: params.doc_number,
          full_name: params.full_name.trim(),
          phone_area_code: params.phone_area_code,
          phone_number: params.phone_number,
          municipio: params.municipio,
          direccion_fiscal: params.direccion_fiscal.trim(),
        },
      },
    });

    if (error) throw error;
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('No se pudo crear la cuenta: correo ya registrado.');
    }

    const newAuthId = data?.user?.id;
    if (newAuthId) {
      // El Admin promueve el rol y asigna la placa en public.taxpayers bajo RLS admin
      const { data: updatedRow, error: updErr } = await supabase
        .from('taxpayers')
        .update({
          role: params.role,
          badge_number: params.badge_number?.trim() || null,
          tax_status: 'solvente',
          is_verified: true,
          ritea_completed: true,
          is_active: true,
        })
        .eq('auth_user_id', newAuthId)
        .select('id, role')
        .maybeSingle();
      if (updErr) throw updErr;
      if (!updatedRow) {
        throw new Error('La cuenta se creó en Auth, pero no se pudo asignar el rol de recaudador en el expediente.');
      }
    }

    return data;
  },

  /** Actualiza expediente fiscal RITEA del usuario autenticado (con soporte offline + imagen local) */
  async updateRiteaProfile(
    taxpayerId: string,
    data: Partial<UserProfile>,
    options?: { localKycUri?: string | null; localKycMime?: string | null }
  ): Promise<UserProfile & { _queuedOffline?: boolean }> {
    const queueIt = async () => {
      const cached = (await authService.getCachedProfile()) || ({} as UserProfile);
      const optimistic: UserProfile = {
        ...cached,
        ...data,
        id: taxpayerId,
        name: data.full_name || cached.name,
        ritea_completed: true,
        updated_at: new Date().toISOString(),
      };
      await authService.saveCachedProfile(optimistic);
      await offlineActionQueue.enqueue('update_ritea_profile', 'Actualizar expediente RITEA', {
        taxpayerId,
        data,
        localKycUri: options?.localKycUri || null,
        localKycMime: options?.localKycMime || null,
      });
      return { ...optimistic, _queuedOffline: true };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { data: updated, error } = await supabase
        .from('taxpayers')
        .update({
          ...data,
          ritea_completed: true,
          updated_at: new Date().toISOString(),
        })
        .eq('id', taxpayerId)
        .select()
        .single();

      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw error;
      }
      const formatted: UserProfile = {
        ...(updated as UserProfile),
        name: (updated as any).full_name,
        credit_balance: Number((updated as any).credit_balance) || 0,
        assigned_debt: Number((updated as any).assigned_debt) || 0,
      };
      await authService.saveCachedProfile(formatted);
      return formatted;
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  /** Actualiza datos básicos del propio perfil (usado por Admin y usuarios, con soporte offline) */
  async updateOwnProfile(
    taxpayerId: string,
    data: Partial<UserProfile>
  ): Promise<UserProfile & { _queuedOffline?: boolean }> {
    const queueIt = async () => {
      const cached = (await authService.getCachedProfile()) || ({} as UserProfile);
      const optimistic: UserProfile = {
        ...cached,
        ...data,
        id: taxpayerId,
        full_name: data.full_name || cached.full_name,
        razon_social: data.full_name || cached.razon_social,
        name: data.full_name || cached.name,
        updated_at: new Date().toISOString(),
      };
      await authService.saveCachedProfile(optimistic);
      await offlineActionQueue.enqueue('update_own_profile', 'Actualizar perfil de usuario', {
        taxpayerId,
        data,
      });
      return { ...optimistic, _queuedOffline: true };
    };

    if (!(await isDeviceOnline())) return queueIt();

    try {
      const { data: updated, error } = await supabase
        .from('taxpayers')
        .update({
          full_name: data.full_name,
          razon_social: data.full_name,
          phone_area_code: data.phone_area_code,
          phone_number: data.phone_number,
          municipio: data.municipio,
          direccion_fiscal: data.direccion_fiscal,
          updated_at: new Date().toISOString(),
        })
        .eq('id', taxpayerId)
        .select()
        .single();

      if (error) {
        if (isNetworkError(error)) return queueIt();
        throw error;
      }
      const formatted: UserProfile = {
        ...(updated as UserProfile),
        name: (updated as any).full_name,
        credit_balance: Number((updated as any).credit_balance) || 0,
        assigned_debt: Number((updated as any).assigned_debt) || 0,
      };
      await authService.saveCachedProfile(formatted);
      return formatted;
    } catch (err) {
      if (isNetworkError(err)) return queueIt();
      throw err;
    }
  },

  /** Cambia la contraseña verificando primero la contraseña actual */
  async changePassword(email: string, currentPassword: string, newPassword: string) {
    const { error: authErr } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password: currentPassword.trim(),
    });
    if (authErr) throw new Error('La contraseña actual es incorrecta.');

    const { error: updErr } = await supabase.auth.updateUser({
      password: newPassword.trim(),
    });
    if (updErr) throw updErr;
    return true;
  },

  async logout() {
    await authService.saveCachedProfile(null);
    await clearQueryCache();
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },
};
