// app/(fiscal)/escanear-qr.tsx
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  Modal,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ScreenHeader } from '@/src/components/ScreenHeader';
import { ActionButton } from '@/src/components/ActionButton';
import { SetaIcon } from '@/src/components/SetaIcon';
import { supabase } from '@/src/services/supabase';
import { useAuthStore } from '@/src/stores/authStore';
import { obligationService } from '@/src/services/obligationService';
import { fiscalOfflineCache, CachedFiscalTaxpayer } from '@/src/services/fiscalOfflineCache';
import { isDeviceOnline, isNetworkError, offlineActionQueue } from '@/src/services/offlineActionQueue';
import { formatBs, getTaxStatusMeta } from '@/src/constants/theme';
import { decimalAmount, getTodayISO, safeAlphanumeric } from '@/src/utils/inputSanitizers';
import { showAlert } from '@/src/utils/alert';
import { useRateLimit } from '@/src/hooks/useRateLimit';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';

export default function EscanearQrScreen() {
  const { profile } = useAuthStore();
  const kb = useKeyboardAvoidance();
  const modalKb = useKeyboardAvoidance(true);
  const { runGuarded } = useRateLimit(2000);
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savingInspection, setSavingInspection] = useState(false);
  const [taxpayerData, setTaxpayerData] = useState<CachedFiscalTaxpayer | null>(null);
  const [modalVisible, setModalVisible] = useState(false);

  const [manualDoc, setManualDoc] = useState('');
  const [resultStatus, setResultStatus] = useState<'aprobada' | 'infraccion' | 'observacion'>('aprobada');
  const [notes, setNotes] = useState('');
  const [fineAmount, setFineAmount] = useState('0');
  const [createFineObligation, setCreateFineObligation] = useState(false);

  useEffect(() => {
    if (permission && !permission.granted) requestPermission();
  }, [permission]);

  const openTaxpayerModal = (found: CachedFiscalTaxpayer) => {
    setTaxpayerData(found);
    const isSolvente =
      found.tax_status === 'solvente' &&
      Number(found.unpaid_obligations_total ?? found.assigned_debt ?? 0) === 0;
    setResultStatus(isSolvente ? 'aprobada' : 'infraccion');
    setNotes(
      isSolvente
        ? 'Inspección satisfactoria: contribuyente solvente.'
        : 'Contribuyente presenta obligaciones pendientes. Se levanta acta de fiscalización.'
    );
    setFineAmount('0');
    setCreateFineObligation(false);
    setModalVisible(true);
  };

  const verifyIdentifier = async (rawData: string) => {
    if (loading) return;
    setScanned(true);
    setLoading(true);
    try {
      const rawTrimmed = rawData.trim();
      let offlineLookupKey = rawTrimmed;
      let isSignedPayload = false;
      if (rawTrimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(rawTrimmed);
          if (parsed?.sig && parsed?.uid && parsed?.exp) {
            isSignedPayload = true;
          }
          offlineLookupKey = parsed.uid || parsed.id || parsed.doc || rawTrimmed;
        } catch (_) {}
      }

      const online = await isDeviceOnline();
      if (!online) {
        const localMatch = await fiscalOfflineCache.findLocal(offlineLookupKey);
        if (!localMatch) {
          throw new Error(
            'Sin conexión y este contribuyente no está en el directorio local descargado.'
          );
        }
        openTaxpayerModal(localMatch);
        return;
      }

      try {
        const { data: rpcData, error } = await supabase.rpc('verify_taxpayer_qr', {
          p_identifier: isSignedPayload ? rawTrimmed : offlineLookupKey,
        });
        if (error) {
          if (isNetworkError(error)) {
            const localMatch = await fiscalOfflineCache.findLocal(offlineLookupKey);
            if (localMatch) {
              openTaxpayerModal(localMatch);
              return;
            }
          }
          throw new Error(error.message || 'Contribuyente no encontrado en el registro RITEA.');
        }
        if (!rpcData) {
          throw new Error('Contribuyente no encontrado en el registro RITEA.');
        }
        const resolved = rpcData as CachedFiscalTaxpayer;
        await fiscalOfflineCache.upsertTaxpayer(resolved);
        openTaxpayerModal(resolved);
      } catch (innerErr: any) {
        if (isNetworkError(innerErr)) {
          const localMatch = await fiscalOfflineCache.findLocal(offlineLookupKey);
          if (localMatch) {
            openTaxpayerModal(localMatch);
            return;
          }
        }
        throw innerErr;
      }
    } catch (err: any) {
      showAlert('Verificación fallida', err.message || 'No se pudo verificar el código QR.', [
        { text: 'Reintentar', onPress: () => setScanned(false) },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleRecordInspection = async () => {
    await runGuarded(async () => {
      if (!profile?.id || !taxpayerData?.id) return;
      const fineNum = parseFloat(fineAmount) || 0;
      if (!notes.trim() || notes.trim().length < 5) {
        showAlert('Observaciones requeridas', 'Describe brevemente el resultado de la inspección.');
        return;
      }

      const issuedAtISO = getTodayISO();
      const dueDateISO = getTodayISO(15);

      const queueInspection = async () => {
        await offlineActionQueue.enqueue(
          'record_fiscal_inspection',
          `Acta fiscal: ${taxpayerData.full_name}`,
          {
            inspectorId: profile.id,
            taxpayerId: taxpayerData.id,
            resultStatus,
            notes: notes.trim(),
            fineAmount: fineNum,
            createFineObligation,
            issuedAtISO,
            dueDateISO,
          }
        );
        showAlert(
          'Acta guardada en cola sin conexión',
          'El acta de fiscalización se guardó en tu dispositivo y se enviará automáticamente al reconectarte.',
          [
            {
              text: 'Aceptar',
              onPress: () => {
                setModalVisible(false);
                setScanned(false);
              },
            },
          ]
        );
      };

      setSavingInspection(true);
      try {
        if (!(await isDeviceOnline())) {
          await queueInspection();
          return;
        }

        let obligationId: string | null = null;
        if (resultStatus === 'infraccion' && createFineObligation && fineNum > 0) {
          const res = await obligationService.createObligationAdmin({
            taxpayerId: taxpayerData.id,
            category: 'multa',
            concept: `Acta de fiscalización: ${notes.trim().slice(0, 140)}`,
            amount: fineNum,
            issuedAtISO,
            dueDateISO,
            registerPaymentNow: false,
          });
          if ((res as any)?._queuedOffline) {
            await queueInspection();
            return;
          }
          obligationId = (res as any)?.obligation_id || null;
        }

        const { error } = await supabase.from('inspections').insert({
          inspector_id: profile.id,
          taxpayer_id: taxpayerData.id,
          result_status: resultStatus,
          notes: notes.trim(),
          fine_amount: fineNum,
          obligation_id: obligationId,
        });
        if (error) {
          if (isNetworkError(error)) {
            await queueInspection();
            return;
          }
          throw error;
        }

        showAlert('Acta registrada', 'El acta de fiscalización fue guardada.', [
          {
            text: 'Aceptar',
            onPress: () => {
              setModalVisible(false);
              setScanned(false);
            },
          },
        ]);
      } catch (err: any) {
        if (isNetworkError(err)) {
          await queueInspection();
        } else {
          showAlert('Error', err.message || 'No se pudo registrar el acta.');
        }
      } finally {
        setSavingInspection(false);
      }
    }, 'guardar el acta de fiscalización');
  };

  const statusMeta = getTaxStatusMeta(taxpayerData?.tax_status || 'deudor');

  return (
    <KeyboardAvoidingView
      behavior={kb.behavior}
      enabled={kb.enabled}
      style={kb.style}
      className="flex-1 bg-slate-50 dark:bg-[#0B1120]"
    >
      <ScreenHeader
        title="Escáner QR fiscal"
        subtitle="Verificación en sitio o búsqueda manual"
        fallbackRoute="/(fiscal)"
      />

      <View className="p-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex-row gap-2 max-w-3xl w-full mx-auto">
        <TextInput
          value={manualDoc}
          onChangeText={setManualDoc}
          placeholder="Buscar por cédula o RIF (ej. 30123456)"
          placeholderTextColor="#64748b"
          accessibilityLabel="Buscar contribuyente por cédula o RIF"
          className="flex-1 min-h-[44px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 text-sm text-slate-900 dark:text-white font-mono"
        />
        <ActionButton
          label="Verificar"
          compact
          onPress={() => manualDoc.trim() && verifyIdentifier(manualDoc)}
        />
      </View>

      {permission?.granted ? (
        <View className="flex-1 relative">
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            onBarcodeScanned={scanned ? undefined : ({ data }) => verifyIdentifier(data)}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          />
          <View
            pointerEvents="none"
            className="absolute inset-0 bg-black/45 justify-center items-center p-6"
          >
            <View className="w-60 h-60 border-4 border-amber-500 rounded-3xl justify-center items-center">
              {loading && <ActivityIndicator size="large" color="#f59e0b" />}
            </View>
            <Text className="text-white text-xs font-semibold mt-5 bg-black/75 px-4 py-2 rounded-full">
              Enfoca el código QR del carnet del contribuyente
            </Text>
          </View>
        </View>
      ) : (
        <View className="flex-1 justify-center items-center p-6 max-w-md w-full mx-auto">
          <Text className="text-slate-700 dark:text-slate-300 text-sm text-center mb-4 leading-5">
            Concede permiso de cámara para escanear códigos QR o usa la búsqueda manual por documento.
          </Text>
          <ActionButton label="Conceder permiso de cámara" icon="camera" onPress={requestPermission} />
        </View>
      )}

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setModalVisible(false);
          setScanned(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={modalKb.behavior}
          enabled={modalKb.enabled}
          style={modalKb.style}
          className="flex-1 justify-end bg-black/75"
        >
          <View className="bg-white dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 rounded-t-3xl p-5 max-h-[88%] max-w-2xl w-full mx-auto">
            <View className="flex-row items-center justify-between gap-2 mb-1">
              <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold">Resultado de verificación</Text>
              {taxpayerData?._fromOfflineCache ? (
                <View className="bg-amber-500/15 border border-amber-500/40 px-2 py-0.5 rounded-full">
                  <Text className="text-amber-700 dark:text-amber-300 text-[10px] font-semibold">
                    Caché offline{taxpayerData._cacheSyncedAt ? ` (${new Date(taxpayerData._cacheSyncedAt).toLocaleDateString('es-VE')})` : ''}
                  </Text>
                </View>
              ) : taxpayerData?.qr_signature_verified ? (
                <View className="bg-emerald-500/15 border border-emerald-500/40 px-2 py-0.5 rounded-full">
                  <Text className="text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                    QR firmado verificado
                  </Text>
                </View>
              ) : null}
            </View>
            <Text className="text-slate-900 dark:text-white text-lg font-bold mb-3">{taxpayerData?.full_name}</Text>

            <ScrollView keyboardShouldPersistTaps="handled">
              <View className="border-y border-slate-200 dark:border-slate-800 py-3 mb-4 gap-1">
                <Text className="text-slate-800 dark:text-slate-200 text-xs font-mono">
                  Documento: {taxpayerData?.doc_type}-{taxpayerData?.doc_number}
                </Text>
                <Text className="text-slate-700 dark:text-slate-300 text-xs font-mono">
                  Teléfono: {taxpayerData?.phone_area_code}-{taxpayerData?.phone_number}
                </Text>
                <Text className="text-slate-700 dark:text-slate-300 text-xs">
                  {taxpayerData?.municipio}: {taxpayerData?.direccion_fiscal}
                </Text>
                <View className="flex-row items-center justify-between mt-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <View className={`px-2.5 py-0.5 rounded-full border ${statusMeta.bg} ${statusMeta.border}`}>
                    <Text className={`text-xs font-semibold ${statusMeta.text}`}>{statusMeta.label}</Text>
                  </View>
                  <Text className="text-amber-700 dark:text-amber-400 text-xs font-mono font-bold">
                    Deuda: {formatBs(taxpayerData?.unpaid_obligations_total || 0)}
                  </Text>
                </View>
              </View>

              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">Dictamen del acta</Text>
              <View className="flex-row gap-2 mb-3">
                <Pressable
                  onPress={() => setResultStatus('aprobada')}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: resultStatus === 'aprobada' }}
                  className={`flex-1 min-h-[42px] rounded-xl border items-center justify-center ${
                    resultStatus === 'aprobada' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <Text className={`text-xs font-semibold ${resultStatus === 'aprobada' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Aprobada</Text>
                </Pressable>
                <Pressable
                  onPress={() => setResultStatus('observacion')}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: resultStatus === 'observacion' }}
                  className={`flex-1 min-h-[42px] rounded-xl border items-center justify-center ${
                    resultStatus === 'observacion' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <Text className={`text-xs font-semibold ${resultStatus === 'observacion' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Observación</Text>
                </Pressable>
                <Pressable
                  onPress={() => setResultStatus('infraccion')}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: resultStatus === 'infraccion' }}
                  className={`flex-1 min-h-[42px] rounded-xl border items-center justify-center ${
                    resultStatus === 'infraccion' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <Text className={`text-xs font-semibold ${resultStatus === 'infraccion' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Infracción</Text>
                </Pressable>
              </View>

              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Observaciones</Text>
              <TextInput
                value={notes}
                onChangeText={(t) => setNotes(safeAlphanumeric(t, 250))}
                multiline
                numberOfLines={3}
                accessibilityLabel="Observaciones de fiscalización"
                className="min-h-[72px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white mb-3"
              />

              {resultStatus === 'infraccion' && (
                <>
                  <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">
                    Monto de multa en Bs. (0 si solo es citación)
                  </Text>
                  <TextInput
                    value={fineAmount}
                    onChangeText={(t) => setFineAmount(decimalAmount(t))}
                    keyboardType="numeric"
                    className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-base text-amber-700 dark:text-amber-400 font-mono mb-2"
                  />
                  <Pressable
                    onPress={() => setCreateFineObligation(!createFineObligation)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: createFineObligation }}
                    className="flex-row items-center gap-2.5 min-h-[44px] mb-3"
                  >
                    <View
                      className={`w-5 h-5 rounded border items-center justify-center ${
                        createFineObligation ? 'bg-amber-600 border-amber-500' : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {createFineObligation && <SetaIcon name="check" size={13} color="#ffffff" />}
                    </View>
                    <Text className="text-slate-700 dark:text-slate-300 text-xs">Generar obligación de multa automáticamente</Text>
                  </Pressable>
                </>
              )}

              <View className="gap-2 mt-2">
                <ActionButton
                  label="Guardar acta de fiscalización"
                  variant="primary"
                  loading={savingInspection}
                  onPress={handleRecordInspection}
                />
                <ActionButton
                  label="Cerrar y escanear otro"
                  variant="secondary"
                  onPress={() => {
                    setModalVisible(false);
                    setScanned(false);
                  }}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
}
