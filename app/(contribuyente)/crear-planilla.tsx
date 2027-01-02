// app/(contribuyente)/crear-planilla.tsx
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { ScreenHeader } from '@/src/components/ScreenHeader';
import { ActionButton } from '@/src/components/ActionButton';
import { SelectPicker } from '@/src/components/SelectPicker';
import { SetaIcon } from '@/src/components/SetaIcon';
import { useAuthStore } from '@/src/stores/authStore';
import { offlineSyncService } from '@/src/services/offlineSyncService';
import { obligationService } from '@/src/services/obligationService';
import { taxService, calculateTaxAmountBs } from '@/src/services/taxService';
import { BANCOS_VENEZUELA, formatBs, getCategoryLabel } from '@/src/constants/theme';
import { Obligation, TaxCatalogItem, TaxCategory, TaxSettings } from '@/src/types';
import { showAlert } from '@/src/utils/alert';
import { decimalAmount, onlyNumbers, safeAlphanumeric } from '@/src/utils/inputSanitizers';
import { declarationPaymentSchema, getFirstZodError, validateReceiptFile } from '@/src/utils/validationSchemas';
import { useRateLimit } from '@/src/hooks/useRateLimit';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';

export default function CrearPlanillaScreen() {
  const router = useRouter();
  const kb = useKeyboardAvoidance();
  const params = useLocalSearchParams<{ category?: string; obligationId?: string; amount?: string }>();
  const { profile } = useAuthStore();
  const { runGuarded } = useRateLimit(2500);

  const [taxSettings, setTaxSettings] = useState<TaxSettings | null>(null);
  const [catalog, setCatalog] = useState<TaxCatalogItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<TaxCatalogItem | null>(null);
  const [linkedObligation, setLinkedObligation] = useState<Obligation | null>(null);

  const [calculationInput, setCalculationInput] = useState('1');
  const [formulaValues, setFormulaValues] = useState<Record<string, string>>({});
  const [loadingConfig, setLoadingConfig] = useState(true);

  const [category, setCategory] = useState<TaxCategory>((params.category as TaxCategory) || 'tfr');
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState(params.amount || '');

  const [paymentMethod, setPaymentMethod] = useState<'pago_movil' | 'transferencia'>('pago_movil');
  const [bankCode, setBankCode] = useState('0102');
  const [referenceNumber, setReferenceNumber] = useState('');

  const [receiptUri, setReceiptUri] = useState<string | null>(null);
  const [receiptMime, setReceiptMime] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const recalc = (
    item: TaxCatalogItem,
    inputNum: number,
    bcv: number,
    fVals: Record<string, string>
  ) => {
    const parsedF: Record<string, number> = {};
    Object.entries(fVals).forEach(([k, v]) => {
      parsedF[k] = parseFloat(String(v).replace(',', '.')) || 0;
    });
    const result = calculateTaxAmountBs(item, inputNum, bcv, parsedF);
    setAmount(result.totalInBs.toFixed(2));
    setCategory(item.category);
    setConcept(`${item.name} (${result.formulaDescription})`.slice(0, 195));
  };

  useEffect(() => {
    async function load() {
      try {
        setLoadingConfig(true);
        const [settings, items] = await Promise.all([
          taxService.getTaxSettings(),
          taxService.getCatalog(true, params.category || 'all'),
        ]);
        setTaxSettings(settings);
        setCatalog(items);

        if (params.obligationId) {
          const obl = await obligationService.getObligationById(params.obligationId);
          if (obl) {
            setLinkedObligation(obl);
            setCategory(obl.category);
            setConcept(obl.concept);
            const rem = Math.max(0, Number(obl.amount) - Number(obl.paid_amount));
            setAmount((params.amount ? Number(params.amount) : rem).toFixed(2));
            return;
          }
        }

        if (items.length > 0) {
          const first = items[0];
          setSelectedItem(first);
          const initF: Record<string, string> = {};
          (first.formula_variables || []).forEach((v) => {
            initF[v.key] = String(v.default_value ?? 0);
          });
          setFormulaValues(initF);
          recalc(first, first.calculation_type === 'percentage' ? 1000 : 1, settings.bcv_rate, initF);
          if (first.calculation_type === 'percentage') setCalculationInput('1000');
        }
      } catch (e) {
        console.warn('Error cargando configuración:', e);
      } finally {
        setLoadingConfig(false);
      }
    }
    load();
  }, [params.category, params.obligationId]);

  const handleSelectItem = (item: TaxCatalogItem) => {
    setSelectedItem(item);
    const initF: Record<string, string> = {};
    (item.formula_variables || []).forEach((v) => {
      initF[v.key] = String(v.default_value ?? 0);
    });
    setFormulaValues(initF);
    const base = item.calculation_type === 'percentage' ? 1000 : 1;
    setCalculationInput(String(base));
    recalc(item, base, taxSettings?.bcv_rate || 45.5, initF);
  };

  const handleInputChange = (text: string) => {
    const clean = decimalAmount(text);
    setCalculationInput(clean);
    if (selectedItem && taxSettings) {
      recalc(selectedItem, parseFloat(clean) || 0, taxSettings.bcv_rate, formulaValues);
    }
  };

  const handleFormulaVarChange = (key: string, text: string) => {
    const clean = decimalAmount(text, 4);
    const next = { ...formulaValues, [key]: clean };
    setFormulaValues(next);
    if (selectedItem && taxSettings) {
      recalc(selectedItem, parseFloat(calculationInput) || 0, taxSettings.bcv_rate, next);
    }
  };

  const handlePickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showAlert('Permiso requerido', 'Permite el acceso a tus imágenes para adjuntar el comprobante.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.75,
    });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      const check = validateReceiptFile({
        uri: asset.uri,
        fileSize: asset.fileSize,
        mimeType: asset.mimeType,
        fileName: asset.fileName,
      });
      if (!check.valid) {
        showAlert('Archivo no válido', check.error || 'Selecciona una imagen menor a 5 MB.');
        return;
      }
      setReceiptUri(asset.uri);
      setReceiptMime(asset.mimeType || 'image/jpeg');
    }
  };

  const handleSubmit = async () => {
    await runGuarded(async () => {
      if (!profile?.id) {
        showAlert('Sesión requerida', 'Inicia sesión nuevamente para continuar.');
        return;
      }

      const numAmount = parseFloat(amount.replace(',', '.'));
      const validation = declarationPaymentSchema.safeParse({
        concept: concept.trim(),
        amount: isNaN(numAmount) ? 0 : numAmount,
        payment_method: paymentMethod,
        bank_code: bankCode.trim(),
        reference_number: referenceNumber.trim(),
        receipt_url: receiptUri || '',
      });

      if (!validation.success) {
        showAlert('Validación de pago', getFirstZodError(validation.error));
        return;
      }

      const valid = validation.data;
      setLoading(true);
      try {
        const res = await offlineSyncService.enqueuePayment({
          taxpayer_id: profile.id,
          obligation_id: linkedObligation?.id || null,
          catalog_item_id: selectedItem?.id || linkedObligation?.catalog_item_id || null,
          tax_type: category,
          category,
          concept: valid.concept,
          amount: valid.amount,
          reference_number: valid.reference_number,
          payment_method: valid.payment_method,
          bank_code: valid.bank_code,
          receipt_local_uri: receiptUri,
          receipt_mime_type: receiptMime,
        });

        showAlert(
          res.syncedOnline ? 'Pago enviado a revisión' : 'Guardado en cola sin conexión',
          res.message,
          [{ text: 'Ver comprobantes', onPress: () => router.replace('/(contribuyente)/comprobantes' as any) }]
        );
      } catch (err: any) {
        showAlert('Error al registrar pago', err.message || 'Verifica los datos e intenta nuevamente.');
      } finally {
        setLoading(false);
      }
    }, 'el envío del pago');
  };

  const linkedRemaining = linkedObligation
    ? Math.max(0, Number(linkedObligation.amount) - Number(linkedObligation.paid_amount))
    : null;
  const parsedAmount = parseFloat(amount) || 0;
  const willCreateSurplus = linkedRemaining !== null && parsedAmount > linkedRemaining;

  const formulaVars =
    !linkedObligation && selectedItem?.calculation_type === 'formula'
      ? selectedItem.formula_variables || []
      : [];

  return (
    <KeyboardAvoidingView
      behavior={kb.behavior}
      enabled={kb.enabled}
      style={kb.style}
      className="flex-1 bg-slate-50 dark:bg-[#0B1120]"
    >
      <ScreenHeader
        title={linkedObligation ? `Pagar ${linkedObligation.planilla_code}` : 'Declarar y pagar'}
        subtitle={params.category ? getCategoryLabel(params.category) : 'Autoliquidación tributaria'}
        fallbackRoute="/(contribuyente)"
      />

      <FlatList
        data={formulaVars}
        keyExtractor={(v) => v.key}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="p-4 pb-12 max-w-3xl w-full mx-auto"
        ListHeaderComponent={
          <View>
            <View className="flex-row justify-between items-center border-b border-slate-200 dark:border-slate-800 pb-3 mb-4">
              <View>
                <Text className="text-slate-600 dark:text-slate-400 text-xs">Tasa oficial BCV / TCMMV</Text>
                <Text className="text-slate-700 dark:text-slate-300 text-xs">Cálculo indexado con respaldo offline</Text>
              </View>
              <Text className="text-amber-700 dark:text-amber-400 text-base font-bold font-mono">
                Bs. {taxSettings ? taxSettings.bcv_rate.toFixed(2) : '45.50'}
              </Text>
            </View>

            {linkedObligation ? (
              <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl mb-4">
                <Text className="text-amber-700 dark:text-amber-400 font-mono text-xs font-semibold mb-1">
                  {linkedObligation.planilla_code} | {getCategoryLabel(linkedObligation.category)}
                </Text>
                <Text className="text-slate-900 dark:text-white font-bold text-sm mb-3">{linkedObligation.concept}</Text>
                <View className="flex-row justify-between border-y border-slate-200 dark:border-slate-800 py-2.5 mb-3">
                  <Text className="text-slate-600 dark:text-slate-400 text-xs">Saldo pendiente</Text>
                  <Text className="text-amber-700 dark:text-amber-400 text-sm font-bold font-mono">
                    {formatBs(linkedRemaining || 0)}
                  </Text>
                </View>
                <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Monto a pagar en Bs.</Text>
                <TextInput
                  value={amount}
                  onChangeText={(t) => setAmount(decimalAmount(t))}
                  keyboardType="numeric"
                  accessibilityLabel="Monto a pagar en bolívares"
                  className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base font-bold text-emerald-700 dark:text-emerald-400 font-mono"
                />
                {willCreateSurplus && (
                  <Text className="text-sky-700 dark:text-sky-400 text-xs mt-2 leading-4">
                    El excedente ({formatBs(parsedAmount - (linkedRemaining || 0))}) no es reembolsable y se acreditará como saldo a favor al aprobarse el pago.
                  </Text>
                )}
              </View>
            ) : (
              <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-t-2xl">
                <Text className="text-slate-900 dark:text-white text-base font-bold mb-1">Concepto tributario</Text>
                <Text className="text-slate-600 dark:text-slate-400 text-xs mb-3">
                  Elige el trámite o especie fiscal para calcular el monto.
                </Text>

                {loadingConfig ? (
                  <ActivityIndicator color="#f59e0b" className="my-4" />
                ) : (
                  <>
                    <SelectPicker
                      label="Trámite o especie fiscal"
                      placeholder="Selecciona un concepto..."
                      value={selectedItem?.id || ''}
                      options={catalog.map((it) => ({
                        value: it.id,
                        label: it.name,
                        subtitle: it.code,
                      }))}
                      onChange={(id) => {
                        const found = catalog.find((it) => it.id === id);
                        if (found) handleSelectItem(found);
                      }}
                      searchPlaceholder="Buscar concepto o código..."
                    />

                    {selectedItem?.calculation_type === 'formula' ? (
                      <View className="border-t border-slate-200 dark:border-slate-800 pt-3">
                        <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold mb-1">Fórmula compuesta</Text>
                        <Text className="text-slate-700 dark:text-slate-300 font-mono text-xs mb-2">
                          {selectedItem.formula_expression}
                        </Text>
                      </View>
                    ) : (
                      <View className="mb-1">
                        <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">
                          {selectedItem?.calculation_type === 'fixed'
                            ? `Cantidad (${selectedItem.unit_name})`
                            : 'Base imponible manual (Bs.)'}
                        </Text>
                        <TextInput
                          value={calculationInput}
                          onChangeText={handleInputChange}
                          keyboardType="numeric"
                          className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base font-bold text-slate-900 dark:text-white font-mono"
                        />
                      </View>
                    )}
                  </>
                )}
              </View>
            )}
          </View>
        }
        renderItem={({ item: v }) => (
          <View className="bg-white dark:bg-slate-900 border-x border-slate-200 dark:border-slate-800 px-5 pb-2.5">
            <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">
              {v.label} ({v.key})
            </Text>
            <TextInput
              value={formulaValues[v.key] ?? ''}
              onChangeText={(t) => handleFormulaVarChange(v.key, t)}
              keyboardType="numeric"
              placeholder={String(v.default_value)}
              placeholderTextColor="#64748b"
              className="min-h-[44px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 text-sm text-slate-900 dark:text-white font-mono"
            />
          </View>
        )}
        ListFooterComponent={
          <View>
            {!linkedObligation && !loadingConfig && (
              <View className="bg-white dark:bg-slate-900 border-x border-b border-slate-200 dark:border-slate-800 px-5 pb-5 rounded-b-2xl mb-4">
                <View className="flex-row justify-between items-center border-y border-slate-200 dark:border-slate-800 py-3 mb-3">
                  <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold">Total a liquidar</Text>
                  <Text className="text-emerald-700 dark:text-emerald-400 text-lg font-bold font-mono">
                    {formatBs(parsedAmount)}
                  </Text>
                </View>

                <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Concepto en planilla</Text>
                <TextInput
                  value={concept}
                  onChangeText={(t) => setConcept(safeAlphanumeric(t, 200))}
                  maxLength={200}
                  multiline
                  className="min-h-[60px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </View>
            )}

            <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl mb-5">
              <Text className="text-slate-900 dark:text-white text-base font-bold mb-3">Comprobante bancario</Text>

              <View className="flex-row gap-2 mb-4">
                <Pressable
                  onPress={() => setPaymentMethod('pago_movil')}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: paymentMethod === 'pago_movil' }}
                  className={`flex-1 min-h-[44px] rounded-xl border flex-row items-center justify-center gap-1.5 ${
                    paymentMethod === 'pago_movil' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <SetaIcon name="wallet" size={15} color={paymentMethod === 'pago_movil' ? '#ffffff' : '#64748b'} />
                  <Text className={`text-xs font-semibold ${paymentMethod === 'pago_movil' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Pago móvil</Text>
                </Pressable>
                <Pressable
                  onPress={() => setPaymentMethod('transferencia')}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: paymentMethod === 'transferencia' }}
                  className={`flex-1 min-h-[44px] rounded-xl border flex-row items-center justify-center gap-1.5 ${
                    paymentMethod === 'transferencia' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <SetaIcon name="bank" size={15} color={paymentMethod === 'transferencia' ? '#ffffff' : '#64748b'} />
                  <Text className={`text-xs font-semibold ${paymentMethod === 'transferencia' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Transferencia</Text>
                </Pressable>
              </View>

              <SelectPicker
                label="Banco emisor"
                value={bankCode}
                options={BANCOS_VENEZUELA.map((b) => ({
                  value: b.code,
                  label: `${b.code} - ${b.name}`,
                }))}
                onChange={setBankCode}
                searchPlaceholder="Buscar banco..."
              />

              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">
                Referencia bancaria (6 a 20 dígitos)
              </Text>
              <TextInput
                value={referenceNumber}
                onChangeText={(t) => setReferenceNumber(onlyNumbers(t, 20))}
                maxLength={20}
                keyboardType="number-pad"
                placeholder="12345678"
                placeholderTextColor="#64748b"
                className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base font-bold text-amber-700 dark:text-amber-400 font-mono mb-4"
              />

              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">
                Captura del comprobante (JPG, PNG o WEBP, máximo 5 MB)
              </Text>
              {receiptUri ? (
                <View className="items-center gap-2">
                  <Image
                    source={{ uri: receiptUri }}
                    alt="Vista previa del comprobante bancario adjunto"
                    accessibilityLabel="Vista previa del comprobante bancario adjunto"
                    className="w-full h-44 rounded-xl border border-emerald-500/40 bg-slate-100 dark:bg-slate-950"
                    resizeMode="contain"
                  />
                  <ActionButton label="Cambiar imagen" variant="secondary" compact onPress={handlePickImage} />
                </View>
              ) : (
                <Pressable
                  onPress={handlePickImage}
                  accessibilityRole="button"
                  accessibilityLabel="Adjuntar comprobante bancario"
                  className="min-h-[88px] border border-dashed border-amber-500/50 bg-slate-100/80 dark:bg-slate-800/50 p-5 rounded-xl items-center justify-center gap-1.5"
                  style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
                >
                  <SetaIcon name="upload" size={20} color="#f59e0b" />
                  <Text className="text-amber-700 dark:text-amber-400 font-semibold text-xs">Adjuntar comprobante bancario</Text>
                  <Text className="text-slate-600 dark:text-slate-400 text-xs">Tamaño máximo 5 MB</Text>
                </Pressable>
              )}
            </View>

            <ActionButton
              label={`Enviar pago (${formatBs(parsedAmount)})`}
              variant="primary"
              loading={loading}
              onPress={handleSubmit}
            />
          </View>
        }
      />
    </KeyboardAvoidingView>
  );
}
