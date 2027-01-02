// app/(contribuyente)/pagar-cuotas.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { ScreenHeader } from '@/src/components/ScreenHeader';
import { ActionButton } from '@/src/components/ActionButton';
import { SelectPicker } from '@/src/components/SelectPicker';
import { SetaIcon } from '@/src/components/SetaIcon';
import { useAuthStore } from '@/src/stores/authStore';
import { offlineSyncService } from '@/src/services/offlineSyncService';
import { BANCO_OPTIONS, formatBs } from '@/src/constants/theme';
import { showAlert } from '@/src/utils/alert';
import { onlyNumbers } from '@/src/utils/inputSanitizers';
import { getFirstZodError, quotaPaymentSchema, validateReceiptFile } from '@/src/utils/validationSchemas';
import { useRateLimit } from '@/src/hooks/useRateLimit';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';

export default function PagarCuotasScreen() {
  const router = useRouter();
  const kb = useKeyboardAvoidance();
  const params = useLocalSearchParams<{ amount?: string; obligationId?: string }>();
  const { profile } = useAuthStore();
  const { runGuarded } = useRateLimit(2500);

  const totalAmount = Math.max(1, Number(params.amount) || 100);
  const [numCuotas, setNumCuotas] = useState<number>(2);
  const [bankCode, setBankCode] = useState('0102');
  const [reference, setReference] = useState('');
  const [receiptUri, setReceiptUri] = useState<string | null>(null);
  const [receiptMime, setReceiptMime] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const quotaAmount = Number((totalAmount / numCuotas).toFixed(2));

  const handlePickReceipt = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showAlert('Permiso requerido', 'Permite acceso a tus imágenes para adjuntar el comprobante.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.75 });
    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      const check = validateReceiptFile({ uri: asset.uri, fileSize: asset.fileSize, mimeType: asset.mimeType, fileName: asset.fileName });
      if (!check.valid) {
        showAlert('Archivo inválido', check.error || 'Archivo no permitido (máximo 5 MB).');
        return;
      }
      setReceiptUri(asset.uri);
      setReceiptMime(asset.mimeType || 'image/jpeg');
    }
  };

  const handleRegisterPayment = async () => {
    await runGuarded(async () => {
      const validation = quotaPaymentSchema.safeParse({
        amount: quotaAmount,
        bank_code: bankCode,
        reference_number: reference.trim(),
      });
      if (!validation.success) {
        showAlert('Validación de pago', getFirstZodError(validation.error));
        return;
      }
      if (!profile?.id) {
        showAlert('Sesión requerida', 'Inicia sesión nuevamente.');
        return;
      }
      if (!receiptUri) {
        showAlert('Comprobante obligatorio', 'Adjunta la captura o foto del pago (máximo 5 MB).');
        return;
      }

      setLoading(true);
      try {
        const res = await offlineSyncService.enqueuePayment({
          taxpayer_id: profile.id,
          obligation_id: params.obligationId || null,
          tax_type: 'tfr',
          category: 'tfr',
          concept: `Cuota 1 de ${numCuotas}: convenio de pago tributario`,
          amount: quotaAmount,
          bank_code: validation.data.bank_code,
          payment_method: 'pago_movil',
          reference_number: validation.data.reference_number,
          receipt_local_uri: receiptUri,
          receipt_mime_type: receiptMime,
        });

        showAlert(
          'Cuota enviada a conciliación',
          `${res.message}\n\nUn administrador verificará la referencia antes de actualizar tu estatus tributario.`,
          [{ text: 'Ver comprobantes', onPress: () => router.replace('/(contribuyente)/comprobantes' as any) }]
        );
      } catch (err: any) {
        showAlert('Error', err.message || 'No se pudo enviar la cuota.');
      } finally {
        setLoading(false);
      }
    }, 'el envío de cuota');
  };

  return (
    <KeyboardAvoidingView
      behavior={kb.behavior}
      enabled={kb.enabled}
      style={kb.style}
      className="flex-1 bg-slate-50 dark:bg-[#0B1120]"
    >
      <ScreenHeader
        title="Convenio de pago en cuotas"
        subtitle="Fraccionamiento sujeto a conciliación bancaria"
        fallbackRoute="/(contribuyente)"
      />

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="p-4 pb-12 max-w-3xl w-full mx-auto">
        <View className="border-b border-slate-200 dark:border-slate-800 pb-4 mb-4">
          <Text className="text-slate-600 dark:text-slate-400 text-xs">Total a fraccionar</Text>
          <Text className="text-amber-700 dark:text-amber-400 text-3xl font-bold font-mono mt-1">{formatBs(totalAmount)}</Text>
        </View>

        <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl mb-4">
          <Text className="text-slate-900 dark:text-white text-sm font-bold mb-3">Modalidad de pago</Text>
          <View className="gap-2.5">
            <Pressable
              onPress={() => setNumCuotas(1)}
              accessibilityRole="radio"
              accessibilityState={{ selected: numCuotas === 1 }}
              className={`p-3.5 min-h-[56px] rounded-xl border flex-row justify-between items-center ${
                numCuotas === 1 ? 'bg-amber-600/15 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
              }`}
            >
              <View className="flex-1 mr-2">
                <Text className={`font-semibold text-sm ${numCuotas === 1 ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-white'}`}>
                  Pago total (1 cuota)
                </Text>
                <Text className="text-xs text-slate-600 dark:text-slate-400">Sujeto a validación administrativa</Text>
              </View>
              <Text className="font-mono font-bold text-sm text-slate-900 dark:text-white">{formatBs(totalAmount)}</Text>
            </Pressable>
            <Pressable
              onPress={() => setNumCuotas(2)}
              accessibilityRole="radio"
              accessibilityState={{ selected: numCuotas === 2 }}
              className={`p-3.5 min-h-[56px] rounded-xl border flex-row justify-between items-center ${
                numCuotas === 2 ? 'bg-amber-600/15 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
              }`}
            >
              <View className="flex-1 mr-2">
                <Text className={`font-semibold text-sm ${numCuotas === 2 ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-white'}`}>
                  2 cuotas quincenales
                </Text>
                <Text className="text-xs text-slate-600 dark:text-slate-400">50% hoy y 50% en 15 días</Text>
              </View>
              <Text className="font-mono font-bold text-sm text-slate-900 dark:text-white">{formatBs(totalAmount / 2)}</Text>
            </Pressable>
            <Pressable
              onPress={() => setNumCuotas(3)}
              accessibilityRole="radio"
              accessibilityState={{ selected: numCuotas === 3 }}
              className={`p-3.5 min-h-[56px] rounded-xl border flex-row justify-between items-center ${
                numCuotas === 3 ? 'bg-amber-600/15 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
              }`}
            >
              <View className="flex-1 mr-2">
                <Text className={`font-semibold text-sm ${numCuotas === 3 ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-white'}`}>
                  3 cuotas mensuales
                </Text>
                <Text className="text-xs text-slate-600 dark:text-slate-400">33% mensual</Text>
              </View>
              <Text className="font-mono font-bold text-sm text-slate-900 dark:text-white">{formatBs(totalAmount / 3)}</Text>
            </Pressable>
          </View>
        </View>

        <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl mb-4">
          <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold mb-1">Cuenta recaudadora SETA</Text>
          <Text className="text-slate-800 dark:text-slate-200 text-xs font-mono">RIF: G-20000146-0</Text>
          <Text className="text-slate-700 dark:text-slate-300 text-xs font-mono">Pago móvil: 0412-8889900 (Banco de Venezuela 0102)</Text>
        </View>

        <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl mb-5">
          <SelectPicker
            label="Banco emisor"
            value={bankCode}
            options={BANCO_OPTIONS}
            onChange={setBankCode}
            searchPlaceholder="Buscar banco..."
          />

          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">
            Referencia bancaria (6 a 20 dígitos)
          </Text>
          <TextInput
            value={reference}
            onChangeText={(t) => setReference(onlyNumbers(t, 20))}
            maxLength={20}
            keyboardType="number-pad"
            placeholder="12345678"
            placeholderTextColor="#64748b"
            className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base text-amber-700 dark:text-amber-400 font-mono mb-4"
          />

          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">Comprobante bancario (máximo 5 MB)</Text>
          {receiptUri ? (
            <View className="items-center gap-2 mb-3">
              <Image
                source={{ uri: receiptUri }}
                alt="Captura del pago de cuota adjuntada"
                accessibilityLabel="Captura del pago de cuota adjuntada"
                className="w-full h-36 rounded-xl bg-slate-100 dark:bg-slate-950"
                resizeMode="contain"
              />
              <ActionButton label="Cambiar foto" variant="secondary" compact onPress={handlePickReceipt} />
            </View>
          ) : (
            <Pressable
              onPress={handlePickReceipt}
              accessibilityRole="button"
              className="min-h-[80px] border border-dashed border-amber-500/50 bg-slate-100/80 dark:bg-slate-800/50 p-5 rounded-xl items-center justify-center gap-1.5 mb-3"
            >
              <SetaIcon name="upload" size={19} color="#f59e0b" />
              <Text className="text-amber-700 dark:text-amber-400 font-semibold text-xs">Adjuntar captura del pago</Text>
            </Pressable>
          )}

          <View className="flex-row justify-between items-center border-t border-slate-200 dark:border-slate-800 pt-3">
            <Text className="text-slate-600 dark:text-slate-400 text-xs">Monto de la cuota</Text>
            <Text className="text-emerald-700 dark:text-emerald-400 font-bold font-mono text-base">{formatBs(quotaAmount)}</Text>
          </View>
        </View>

        <ActionButton
          label="Enviar pago de cuota a revisión"
          loading={loading}
          onPress={handleRegisterPayment}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
