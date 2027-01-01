// app/(admin)/perfil.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  FlatList,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { ScreenHeader } from '@/src/components/ScreenHeader';
import { PhoneInput } from '@/src/components/PhoneInput';
import { SelectPicker } from '@/src/components/SelectPicker';
import { ActionButton } from '@/src/components/ActionButton';
import { ThemeToggleButton } from '@/src/components/ThemeToggleButton';
import { useAuthStore } from '@/src/stores/authStore';
import { authService } from '@/src/services/auth';
import { MUNICIPIOS_ARAGUA, MUNICIPIO_OPTIONS } from '@/src/constants/theme';
import { showAlert } from '@/src/utils/alert';
import { safeAlphanumeric } from '@/src/utils/inputSanitizers';
import { changePasswordSchema, getFirstZodError } from '@/src/utils/validationSchemas';
import { useRateLimit } from '@/src/hooks/useRateLimit';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';

export default function AdminPerfilScreen() {
  const { profile, setProfile } = useAuthStore();
  const kb = useKeyboardAvoidance();
  const { runGuarded } = useRateLimit(2000);

  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [areaCode, setAreaCode] = useState(profile?.phone_area_code || '0412');
  const [phoneNumber, setPhoneNumber] = useState((profile?.phone_number || '').slice(-7));
  const [municipio, setMunicipio] = useState(profile?.municipio || MUNICIPIOS_ARAGUA[0]);
  const [direccion, setDireccion] = useState(profile?.direccion_fiscal || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  const handleSaveProfile = async () => {
    await runGuarded(async () => {
      if (!profile?.id) return;
      if (fullName.trim().length < 3) {
        showAlert('Validación', 'El nombre debe tener al menos 3 caracteres.');
        return;
      }
      if (!/^\d{7}$/.test(phoneNumber.trim())) {
        showAlert('Validación', 'El teléfono debe tener exactamente 7 dígitos después del código de área.');
        return;
      }
      if (direccion.trim().length < 10) {
        showAlert('Validación', 'La dirección debe tener al menos 10 caracteres.');
        return;
      }
      setSavingProfile(true);
      try {
        const updated = await authService.updateOwnProfile(profile.id, {
          full_name: fullName.trim(),
          phone_area_code: areaCode,
          phone_number: phoneNumber.trim(),
          municipio,
          direccion_fiscal: direccion.trim(),
        });
        setProfile(updated);
        showAlert(
          updated._queuedOffline ? 'Guardado en cola sin conexión' : 'Perfil actualizado',
          updated._queuedOffline
            ? 'Tus datos de administrador se guardaron localmente y se sincronizarán al reconectarte.'
            : 'Tus datos de administrador se guardaron.'
        );
      } catch (err: any) {
        showAlert('Error', err.message || 'No se pudo actualizar el perfil.');
      } finally {
        setSavingProfile(false);
      }
    }, 'actualizar perfil');
  };

  const handleChangePassword = async () => {
    await runGuarded(async () => {
      if (!profile?.email) {
        showAlert('Error', 'No se encontró tu correo electrónico.');
        return;
      }
      const validation = changePasswordSchema.safeParse({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      if (!validation.success) {
        showAlert('Validación de contraseña', getFirstZodError(validation.error));
        return;
      }
      setSavingPass(true);
      try {
        await authService.changePassword(profile.email, currentPassword, newPassword);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        showAlert('Contraseña actualizada', 'Tu contraseña de administrador fue cambiada.');
      } catch (err: any) {
        showAlert('Error', err.message || 'No se pudo cambiar la contraseña.');
      } finally {
        setSavingPass(false);
      }
    }, 'cambiar contraseña');
  };

  return (
    <KeyboardAvoidingView
      behavior={kb.behavior}
      enabled={kb.enabled}
      style={kb.style}
      className="flex-1 bg-slate-50 dark:bg-[#0B1120]"
    >
      <ScreenHeader
        title="Mi perfil administrador"
        subtitle="Datos personales y seguridad de acceso"
        fallbackRoute="/(admin)"
      />

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="p-4 pb-12 max-w-3xl w-full mx-auto">
        <View className="mb-5">
          <ThemeToggleButton variant="segmented" />
        </View>

        <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 mb-5">
          <Text className="text-slate-900 dark:text-white text-base font-bold mb-1">Datos del administrador</Text>
          <Text className="text-amber-700 dark:text-amber-400 font-mono text-xs mb-4">
            {profile?.doc_type}-{profile?.doc_number} | {profile?.email}
          </Text>

          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Nombre completo</Text>
          <TextInput
            value={fullName}
            onChangeText={(t) => setFullName(safeAlphanumeric(t, 120))}
            className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base text-slate-900 dark:text-white mb-4"
          />

          <PhoneInput
            areaCode={areaCode}
            phoneNumber={phoneNumber}
            onChangeAreaCode={setAreaCode}
            onChangePhoneNumber={setPhoneNumber}
          />

          <SelectPicker
            label="Municipio"
            value={municipio}
            options={MUNICIPIO_OPTIONS}
            onChange={setMunicipio}
            searchPlaceholder="Buscar municipio de Aragua..."
          />

          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Dirección institucional</Text>
          <TextInput
            value={direccion}
            onChangeText={(t) => setDireccion(safeAlphanumeric(t, 250))}
            multiline
            className="min-h-[64px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-base text-slate-900 dark:text-white mb-4"
          />

          <ActionButton label="Guardar datos" loading={savingProfile} onPress={handleSaveProfile} />
        </View>

        <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <Text className="text-slate-900 dark:text-white text-base font-bold mb-1">Cambiar contraseña</Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs mb-4">
            Mínimo 8 caracteres con mayúscula, minúscula y número.
          </Text>

          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Contraseña actual</Text>
          <TextInput
            value={currentPassword}
            onChangeText={setCurrentPassword}
            secureTextEntry
            placeholder="Ingresa tu contraseña actual"
            placeholderTextColor="#64748b"
            className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base text-slate-900 dark:text-white mb-3"
          />

          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Nueva contraseña</Text>
          <TextInput
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry
            placeholder="Nueva contraseña"
            placeholderTextColor="#64748b"
            className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base text-slate-900 dark:text-white mb-3"
          />

          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Confirmar nueva contraseña</Text>
          <TextInput
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
            placeholder="Repite la nueva contraseña"
            placeholderTextColor="#64748b"
            className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base text-slate-900 dark:text-white mb-4"
          />

          <ActionButton
            label="Actualizar contraseña"
            variant="secondary"
            loading={savingPass}
            onPress={handleChangePassword}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
