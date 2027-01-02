// app/(auth)/registro.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { ScreenHeader } from '@/src/components/ScreenHeader';
import { IdentityDocInput } from '@/src/components/IdentityDocInput';
import { PhoneInput } from '@/src/components/PhoneInput';
import { SelectPicker } from '@/src/components/SelectPicker';
import { ActionButton } from '@/src/components/ActionButton';
import { SetaIcon } from '@/src/components/SetaIcon';
import { authService } from '@/src/services/auth';
import { showAlert } from '@/src/utils/alert';
import { safeAlphanumeric } from '@/src/utils/inputSanitizers';
import { getFirstZodError, registroAuthSchema } from '@/src/utils/validationSchemas';
import { MUNICIPIOS_ARAGUA, MUNICIPIO_OPTIONS } from '@/src/constants/theme';
import { DocType } from '@/src/types';
import { useRateLimit } from '@/src/hooks/useRateLimit';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';

export default function RegistroScreen() {
  const router = useRouter();
  const kb = useKeyboardAvoidance();
  const { runGuarded } = useRateLimit(2500);

  const [docType, setDocType] = useState<DocType>('V');
  const [docNumber, setDocNumber] = useState('');
  const [name, setName] = useState('');
  const [areaCode, setAreaCode] = useState('0412');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [municipio, setMunicipio] = useState<string>(MUNICIPIOS_ARAGUA[0]);
  const [direccionFiscal, setDireccionFiscal] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [claimCode, setClaimCode] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(false);

  const isJuridico = docType === 'J' || docType === 'G' || docType === 'C';

  const handleRegister = async () => {
    await runGuarded(async () => {
      const validation = registroAuthSchema.safeParse({
        doc_type: docType,
        doc_number: docNumber.trim(),
        name: name.trim(),
        phone_area_code: areaCode,
        phone_number: phoneNumber.trim(),
        municipio,
        direccion_fiscal: direccionFiscal.trim(),
        email: email.trim(),
        password,
        confirmPassword,
        acceptedTerms,
      });

      if (!validation.success) {
        showAlert('Validación de registro', getFirstZodError(validation.error));
        return;
      }

      const valid = validation.data;
      setLoading(true);
      try {
        const res = await authService.register({
          doc_type: valid.doc_type,
          doc_number: valid.doc_number,
          name: valid.name,
          phone_area_code: valid.phone_area_code,
          phone_number: valid.phone_number,
          municipio: valid.municipio,
          direccion_fiscal: valid.direccion_fiscal,
          email: valid.email,
          password: valid.password,
          claim_code: claimCode.trim() || undefined,
        });

        const linkedMsg = res.linkedInsitu
          ? '\n\nSe vinculó tu expediente previo registrado in situ.'
          : '';

        showAlert(
          'Registro completado',
          `Cuenta tributaria ${valid.doc_type}-${valid.doc_number} creada.${linkedMsg}`,
          [{ text: 'Ir al inicio de sesión', onPress: () => router.replace('/(auth)/login' as any) }]
        );
      } catch (err: any) {
        showAlert('Error de registro', err.message || 'No se pudo completar el registro.');
      } finally {
        setLoading(false);
      }
    }, 'el registro');
  };

  return (
    <KeyboardAvoidingView
      behavior={kb.behavior}
      enabled={kb.enabled}
      style={kb.style}
      className="flex-1 bg-slate-50 dark:bg-[#0B1120]"
    >
      <ScreenHeader
        title="Registro RITEA"
        subtitle="Inscripción de contribuyente"
        fallbackRoute="/(auth)/login"
      />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="p-4 pb-12 max-w-lg w-full mx-auto"
      >
        <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <Text className="text-slate-900 dark:text-white text-lg font-bold mb-1">Crear cuenta tributaria</Text>
          <Text className="text-slate-600 dark:text-slate-400 text-xs mb-5 leading-5">
            Verificamos la disponibilidad de correo y documento antes de registrar tu cuenta.
          </Text>

          <IdentityDocInput
            docType={docType}
            docNumber={docNumber}
            onChangeDocType={setDocType}
            onChangeDocNumber={setDocNumber}
          />

          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">
            {isJuridico ? 'Razón social (mínimo 3 caracteres)' : 'Nombres y apellidos (mínimo 3 caracteres)'}
          </Text>
          <TextInput
            value={name}
            onChangeText={(text) => setName(safeAlphanumeric(text, 120))}
            maxLength={120}
            placeholder={isJuridico ? 'Ej. Inversiones Aragua C.A.' : 'Ej. Pedro José Pérez'}
            placeholderTextColor="#64748b"
            className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-base text-slate-900 dark:text-white mb-4"
          />

          <PhoneInput
            areaCode={areaCode}
            phoneNumber={phoneNumber}
            onChangeAreaCode={setAreaCode}
            onChangePhoneNumber={setPhoneNumber}
            label="Teléfono móvil o local"
          />

          <SelectPicker
            label="Municipio"
            value={municipio}
            options={MUNICIPIO_OPTIONS}
            onChange={setMunicipio}
            searchPlaceholder="Buscar municipio de Aragua..."
          />

          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">
            Domicilio fiscal (mínimo 10 caracteres)
          </Text>
          <TextInput
            value={direccionFiscal}
            onChangeText={(text) => setDireccionFiscal(safeAlphanumeric(text, 250))}
            maxLength={250}
            multiline
            numberOfLines={2}
            placeholder="Av. Las Delicias, Edif. Centro, Piso 2, Maracay"
            placeholderTextColor="#64748b"
            className="min-h-[64px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-base text-slate-900 dark:text-white mb-4"
          />

          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">Correo electrónico</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="correo@ejemplo.com"
            placeholderTextColor="#64748b"
            className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-base text-slate-900 dark:text-white mb-4"
          />

          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">
            Contraseña (mínimo 8 caracteres, mayúscula, minúscula y número)
          </Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="Crea una contraseña segura"
            placeholderTextColor="#64748b"
            className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-base text-slate-900 dark:text-white mb-4"
          />

          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">Confirmar contraseña</Text>
          <TextInput
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
            placeholder="Repite la contraseña"
            placeholderTextColor="#64748b"
            className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-base text-slate-900 dark:text-white mb-4"
          />

          <View className="flex-row justify-between items-center mb-1.5">
            <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold">
              Código de activación in-situ
            </Text>
            <Text className="text-xs text-slate-600 dark:text-slate-400">Opcional</Text>
          </View>
          <TextInput
            value={claimCode}
            onChangeText={(t) => setClaimCode(t.toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 20))}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="SETA-XXXX-XXXX (solo si fuiste registrado en campo)"
            placeholderTextColor="#64748b"
            accessibilityLabel="Código de activación in-situ opcional"
            className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-mono text-slate-900 dark:text-white mb-4"
          />

          <Pressable
            onPress={() => setAcceptedTerms(!acceptedTerms)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: acceptedTerms }}
            className="flex-row items-center mb-6 p-3 min-h-[48px] bg-slate-100 dark:bg-slate-800/70 rounded-xl border border-slate-300 dark:border-slate-700"
          >
            <View
              className={`w-5 h-5 rounded-md border items-center justify-center mr-3 ${
                acceptedTerms ? 'bg-amber-600 border-amber-500' : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
              }`}
            >
              {acceptedTerms && <SetaIcon name="check" size={13} color="#ffffff" />}
            </View>
            <Text className="flex-1 text-xs text-slate-700 dark:text-slate-300 leading-4">
              Acepto los términos de servicio y la política de datos del SETA Aragua.
            </Text>
          </Pressable>

          <ActionButton
            label="Completar registro"
            onPress={handleRegister}
            loading={loading}
            variant="primary"
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
