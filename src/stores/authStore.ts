// src/stores/authStore.ts
import { create } from 'zustand';
import { Session, User } from '@supabase/supabase-js';
import { UserProfile } from '@/src/types';

interface AuthState {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  profileResolved: boolean;
  isLoading: boolean;
  setSession: (session: Session | null) => void;
  setProfile: (profile: UserProfile | null) => void;
  setAuth: (session: Session | null, profile: UserProfile | null, isLoading?: boolean) => void;
  setLoading: (isLoading: boolean) => void;
  clear: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  session: null,
  user: null,
  profile: null,
  profileResolved: false,
  isLoading: true,
  setSession: (session) =>
    set({
      session,
      user: session?.user ?? null,
    }),
  setProfile: (profile) => set({ profile, profileResolved: true }),
  setAuth: (session, profile, isLoading = false) =>
    set({
      session,
      user: session?.user ?? null,
      profile,
      profileResolved: true,
      isLoading,
    }),
  setLoading: (isLoading) => set({ isLoading }),
  clear: () =>
    set({
      session: null,
      user: null,
      profile: null,
      profileResolved: true,
      isLoading: false,
    }),
}));

