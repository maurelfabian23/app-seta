// app/(auth)/login.tsx
import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { authService } from '@/src/services/auth';
import { useAuthStore } from '@/src/stores/authStore';
import { SetaLogo } from '@/src/components/SetaLogo';
import { ActionButton } from '@/src/components/ActionButton';
import { ThemeToggleButton } from '@/src/components/ThemeToggleButton';
import { showAlert } from '@/src/utils/alert';
import { useRateLimit } from '@/src/hooks/useRateLimit';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';
import { useStatusBarTop } from '@/src/hooks/useStatusBarTop';

export default function LoginScreen() {
  const router = useRouter();
  const statusBarTop = useStatusBarTop();
  const kb = useKeyboardAvoidance();
  const passwordInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const { setAuth } = useAuthStore();
  const { runGuarded } = useRateLimit(1500);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    await runGuarded(async () => {
      if (!identifier.trim() || !password.trim()) {
        showAlert('Datos requeridos', 'Ingresa tu RIF, cédula o correo electrónico y tu contraseña.');
        return;
      }
      setLoading(true);
      try {
        const loginResult = await authService.login(identifier, password);
        if (loginResult.session) {
          setAuth(loginResult.session, loginResult.profile, false);
        }
        const targetRole = loginResult.role;
        if (targetRole === 'admin') router.replace('/(admin)' as any);
        else if (targetRole === 'fiscal' || targetRole === 'cobrador') router.replace('/(fiscal)' as any);
        else router.replace('/(contribuyente)' as any);
      } catch (err: any) {
        showAlert('Error de acceso', err.message || 'Credenciales incorrectas o problema de conexión.');
      } finally {
        setLoading(false);
      }
    }, 'iniciar sesión');
  };

  return (
    <View className="flex-1 bg-slate-50 dark:bg-[#0B1120]" style={{ paddingTop: statusBarTop }}>
      <View className="h-[2px] w-full flex-row">
        <View className="flex-1 bg-amber-500" />
        <View className="flex-1 bg-red-700" />
        <View className="flex-1 bg-blue-700" />
      </View>

      <View className="px-5 pt-3 flex-row justify-end max-w-md w-full mx-auto">
        <ThemeToggleButton variant="icon" tone="surface" />
      </View>

      <KeyboardAvoidingView
        behavior={kb.behavior}
        enabled={kb.enabled}
        style={kb.style}
        className="flex-1"
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerClassName="flex-grow justify-center px-5 py-10"
        >
        <View className="max-w-md w-full mx-auto">
          <View className="items-center mb-8">
            <SetaLogo size="lg" variant="full" />
          </View>

          <View className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800">
            <Text className="text-slate-900 dark:text-white text-xl font-bold mb-1">Iniciar sesión</Text>
            <Text className="text-slate-600 dark:text-slate-400 text-xs mb-6 leading-5">
              Ingresa con tu RIF, cédula (ej. J-30123456) o correo registrado.
            </Text>

            <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">
              RIF, cédula o correo electrónico
            </Text>
            <TextInput
              placeholder="J-30123456 o correo@ejemplo.com"
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              onSubmitEditing={() => passwordInputRef.current?.focus()}
              accessibilityLabel="RIF, cédula o correo electrónico"
              placeholderTextColor="#64748b"
              className="min-h-[48px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-base text-slate-900 dark:text-white mb-4"
            />

            <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">
              Contraseña
            </Text>
            <TextInput
              ref={passwordInputRef}
              placeholder="Tu contraseña"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              returnKeyType="done"
              onSubmitEditing={handleLogin}
              accessibilityLabel="Contraseña"
              placeholderTextColor="#64748b"
              className="min-h-[48px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-base text-slate-900 dark:text-white mb-6"
            />

            <ActionButton
              label="Ingresar al sistema"
              onPress={handleLogin}
              loading={loading}
              variant="primary"
            />

            <Pressable
              onPress={() => router.push('/(auth)/registro' as any)}
              accessibilityRole="link"
              className="mt-4 min-h-[44px] items-center justify-center"
              style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
            >
              <Text className="text-slate-600 dark:text-slate-400 text-xs">
                ¿Aún no tienes cuenta RITEA?{' '}
                <Text className="text-amber-700 dark:text-amber-400 font-semibold">Regístrate aquí</Text>
              </Text>
            </Pressable>
          </View>
        </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
