// src/stores/themeStore.ts
import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance, Platform } from 'react-native';
import { colorScheme } from 'nativewind';

export type ThemePreference = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

const THEME_STORAGE_KEY = '@seta/theme-preference';

function getSystemTheme(): ResolvedTheme {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
}

function resolveTheme(preference: ThemePreference): ResolvedTheme {
  if (preference === 'system') {
    return getSystemTheme();
  }
  return preference;
}

function applyNativeWindAndDom(preference: ThemePreference, resolved: ResolvedTheme) {
  try {
    colorScheme.set(preference);
  } catch (_) {
    try {
      colorScheme.set(resolved);
    } catch (_) {}
  }

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (resolved === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.colorScheme = resolved;
  }
}

export const THEME_COLORS = {
  dark: {
    canvas: '#0B1120',
    header: '#071738',
    surface: '#0f172a',
    surfaceAlt: '#1e293b',
    border: '#1e293b',
    borderStrong: '#334155',
    text: '#f8fafc',
    textSecondary: '#cbd5e1',
    textMuted: '#94a3b8',
    placeholder: '#64748b',
    accent: '#f59e0b',
    icon: '#cbd5e1',
  },
  light: {
    canvas: '#f8fafc',
    header: '#071738',
    surface: '#ffffff',
    surfaceAlt: '#f1f5f9',
    border: '#e2e8f0',
    borderStrong: '#cbd5e1',
    text: '#0f172a',
    textSecondary: '#334155',
    textMuted: '#64748b',
    placeholder: '#94a3b8',
    accent: '#d97706',
    icon: '#475569',
  },
} as const;

interface ThemeState {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  hydrated: boolean;
  hydrateTheme: () => Promise<void>;
  setPreference: (preference: ThemePreference) => Promise<void>;
  toggleTheme: () => Promise<void>;
  syncSystemTheme: () => void;
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  preference: 'dark',
  resolvedTheme: 'dark',
  hydrated: false,

  hydrateTheme: async () => {
    let saved: ThemePreference = 'dark';
    try {
      const raw = await AsyncStorage.getItem(THEME_STORAGE_KEY);
      if (raw === 'dark' || raw === 'light' || raw === 'system') {
        saved = raw;
      }
    } catch (_) {}

    const resolved = resolveTheme(saved);
    applyNativeWindAndDom(saved, resolved);
    set({ preference: saved, resolvedTheme: resolved, hydrated: true });
  },

  setPreference: async (preference) => {
    const resolved = resolveTheme(preference);
    applyNativeWindAndDom(preference, resolved);
    set({ preference, resolvedTheme: resolved });
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch (_) {}
  },

  toggleTheme: async () => {
    const next: ThemePreference = get().resolvedTheme === 'dark' ? 'light' : 'dark';
    await get().setPreference(next);
  },

  syncSystemTheme: () => {
    const { preference } = get();
    if (preference !== 'system') return;
    const resolved = resolveTheme('system');
    applyNativeWindAndDom('system', resolved);
    set({ resolvedTheme: resolved });
  },
}));

export function useAppTheme() {
  const preference = useThemeStore((s) => s.preference);
  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const setPreference = useThemeStore((s) => s.setPreference);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);

  const isDark = resolvedTheme === 'dark';
  const colors = isDark ? THEME_COLORS.dark : THEME_COLORS.light;

  return {
    preference,
    resolvedTheme,
    isDark,
    colors,
    setPreference,
    toggleTheme,
  };
}
