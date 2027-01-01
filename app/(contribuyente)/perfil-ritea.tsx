// app/(contribuyente)/perfil-ritea.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  ActivityIndicator,
  Image,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { ScreenHeader } from '@/src/components/ScreenHeader';
import { ThemeToggleButton } from '@/src/components/ThemeToggleButton';
import { PhoneInput } from '@/src/components/PhoneInput';
import { SelectPicker } from '@/src/components/SelectPicker';
import { ActionButton } from '@/src/components/ActionButton';
import { SetaIcon } from '@/src/components/SetaIcon';
import { exportHtmlToPdf } from '@/src/utils/fileExport';
import { useAuthStore } from '@/src/stores/authStore';
import { authService } from '@/src/services/auth';
import { supabase } from '@/src/services/supabase';
import { MUNICIPIOS_ARAGUA, MUNICIPIO_OPTIONS } from '@/src/constants/theme';
import { showAlert } from '@/src/utils/alert';
import { onlyLetters, onlyNumbers, safeAlphanumeric } from '@/src/utils/inputSanitizers';
import { getFirstZodError, riteaProfileSchema, validateReceiptFile } from '@/src/utils/validationSchemas';
import { useRateLimit } from '@/src/hooks/useRateLimit';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';

export default function PerfilRiteaScreen() {
  const router = useRouter();
  const kb = useKeyboardAvoidance();
  const { profile, setProfile } = useAuthStore();
  const { runGuarded } = useRateLimit(2000);

  const isJuridico = profile?.doc_type === 'J' || profile?.doc_type === 'G' || profile?.doc_type === 'C';

  const [razonSocial, setRazonSocial] = useState(profile?.razon_social || profile?.full_name || '');
  const [areaCode, setAreaCode] = useState(profile?.phone_area_code || '0412');
  const [phoneNumber, setPhoneNumber] = useState((profile?.phone_number || '').slice(-7));
  const [municipio, setMunicipio] = useState(profile?.municipio || MUNICIPIOS_ARAGUA[0]);
  const [parroquia, setParroquia] = useState(profile?.parroquia || '');
  const [direccionFiscal, setDireccionFiscal] = useState(profile?.direccion_fiscal || '');
  const [representanteLegal, setRepresentanteLegal] = useState(profile?.representante_legal || '');
  const [cedulaRepresentante, setCedulaRepresentante] = useState(profile?.cedula_representante || '');
  const [rifDocumentUrl, setRifDocumentUrl] = useState<string | null>(profile?.rif_document_url || null);
  const [localKycMime, setLocalKycMime] = useState<string | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [loading, setLoading] = useState(false);

  const handlePickDocument = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showAlert('Permiso requerido', 'Se requiere acceso a las imágenes para cargar el documento.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      const check = validateReceiptFile({ uri: asset.uri, fileSize: asset.fileSize, mimeType: asset.mimeType, fileName: asset.fileName });
      if (!check.valid) {
        showAlert('Archivo no válido', check.error || 'Selecciona una imagen menor a 5 MB.');
        return;
      }
      await uploadKyc(asset.uri, asset.mimeType || 'image/jpeg');
    }
  };

  const uploadKyc = async (uri: string, mimeType: string) => {
    if (!profile?.id) return;
    setUploadingDoc(true);
    try {
      const { isDeviceOnline, isNetworkError } = await import('@/src/services/offlineActionQueue');
      if (!(await isDeviceOnline())) {
        setRifDocumentUrl(uri);
        setLocalKycMime(mimeType);
        showAlert(
          'Documento guardado localmente',
          'Sin conexión. La imagen KYC se subirá automáticamente al guardar tu expediente y reconectarte.'
        );
        return;
      }

      const response = await fetch(uri);
      const blob = await response.blob();
      const fileName = `kyc_${profile.id}_${Date.now()}.jpg`;
      const { error } = await supabase.storage
        .from('kyc_documents')
        .upload(fileName, blob, { contentType: mimeType, upsert: true });
      if (error) {
        if (isNetworkError(error)) {
          setRifDocumentUrl(uri);
          setLocalKycMime(mimeType);
          showAlert(
            'Documento guardado localmente',
            'Sin conexión estable. La imagen KYC se subirá automáticamente al reconectarte.'
          );
          return;
        }
        throw error;
      }
      const { data } = supabase.storage.from('kyc_documents').getPublicUrl(fileName);
      setRifDocumentUrl(data.publicUrl);
      setLocalKycMime(null);
      showAlert('Documento cargado', 'Imagen del documento KYC guardada correctamente.');
    } catch (err: any) {
      const { isNetworkError } = await import('@/src/services/offlineActionQueue');
      if (isNetworkError(err)) {
        setRifDocumentUrl(uri);
        setLocalKycMime(mimeType);
        showAlert(
          'Documento guardado localmente',
          'Sin conexión. La imagen KYC se subirá automáticamente al reconectarte.'
        );
      } else {
        showAlert('Error al subir', err.message || 'No se pudo cargar el documento.');
      }
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleSave = async () => {
    await runGuarded(async () => {
      if (!profile?.id) return;
      const validation = riteaProfileSchema.safeParse({
        doc_type: profile.doc_type,
        doc_number: profile.doc_number,
        razon_social: razonSocial.trim(),
        phone_area_code: areaCode,
        phone_number: phoneNumber.trim(),
        municipio,
        parroquia: parroquia.trim(),
        direccion_fiscal: direccionFiscal.trim(),
        isJuridico,
        representante_legal: isJuridico ? representanteLegal.trim() : undefined,
        cedula_representante: isJuridico ? cedulaRepresentante.trim() : undefined,
        rif_document_url: rifDocumentUrl || '',
      });
      if (!validation.success) {
        showAlert('Validación RITEA', getFirstZodError(validation.error));
        return;
      }
      const v = validation.data;
      const isLocalUri = Boolean(v.rif_document_url && !v.rif_document_url.startsWith('http'));
      setLoading(true);
      try {
        const updated = await authService.updateRiteaProfile(
          profile.id,
          {
            full_name: v.razon_social,
            razon_social: v.razon_social,
            phone_area_code: v.phone_area_code,
            phone_number: v.phone_number,
            municipio: v.municipio,
            parroquia: v.parroquia,
            direccion_fiscal: v.direccion_fiscal,
            representante_legal: isJuridico ? v.representante_legal : null,
            cedula_representante: isJuridico ? v.cedula_representante : null,
            rif_document_url: v.rif_document_url,
          },
          isLocalUri ? { localKycUri: v.rif_document_url, localKycMime } : undefined
        );
        setProfile(updated);
        showAlert(
          updated._queuedOffline ? 'Guardado en cola sin conexión' : 'Expediente actualizado',
          updated._queuedOffline
            ? 'Tus cambios del expediente RITEA se guardaron localmente y se enviarán automáticamente al reconectarte.'
            : 'Tus datos RITEA se guardaron y fueron enviados para verificación.',
          [{ text: 'Aceptar', onPress: () => router.back() }]
        );
      } catch (err: any) {
        showAlert('Error', err.message || 'No se pudo actualizar el expediente.');
      } finally {
        setLoading(false);
      }
    }, 'guardar expediente');
  };

  const handleDownloadPdf = async () => {
    if (!profile?.is_verified) {
      showAlert('Verificación pendiente', 'Tu expediente aún debe ser aprobado por la administración SETA.');
      return;
    }
    const html = `<html><body style="font-family:Arial;padding:32px;color:#0f172a;">
      <h2 style="color:#071738;margin:0;">Gobierno Bolivariano del Estado Aragua</h2>
      <h3 style="color:#c2182b;margin:4px 0 20px;">Certificado Oficial RITEA (SETA)</h3>
      <p><strong>Contribuyente:</strong> ${profile.full_name}</p>
      <p><strong>Documento (${isJuridico ? 'RIF' : 'Cédula'}):</strong> ${profile.doc_type}-${profile.doc_number}</p>
      <p><strong>Teléfono:</strong> ${profile.phone_area_code}-${profile.phone_number}</p>
      <p><strong>Domicilio fiscal:</strong> ${profile.municipio}, ${profile.direccion_fiscal}</p>
      <p><strong>Código:</strong> SETA-RITEA-${profile.id.substring(0, 8).toUpperCase()}</p>
    </body></html>`;
    try {
      await exportHtmlToPdf(
        html,
        `certificado_ritea_${profile.doc_type}_${profile.doc_number}.pdf`,
        'Certificado Oficial RITEA (PDF)'
      );
    } catch (e: any) {
      showAlert('Error PDF', e.message || 'No se pudo generar el certificado.');
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={kb.behavior}
      enabled={kb.enabled}
      style={kb.style}
      className="flex-1 bg-slate-50 dark:bg-[#0B1120]"
    >
      <ScreenHeader
        title="Expediente fiscal RITEA"
        subtitle="Verificación de identidad KYC y domicilio"
        fallbackRoute="/(contribuyente)"
      />

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="p-4 pb-12 max-w-3xl w-full mx-auto">
        <View
          className={`p-4 rounded-xl border mb-4 flex-row items-center gap-3 ${
            profile?.is_verified
              ? 'bg-emerald-500/10 border-emerald-500/40'
              : 'bg-amber-500/10 border-amber-500/40'
          }`}
        >
          <SetaIcon name={profile?.is_verified ? 'check' : 'clock'} size={18} color={profile?.is_verified ? '#10b981' : '#f59e0b'} />
          <View className="flex-1">
            <Text className={`text-xs font-bold ${profile?.is_verified ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'}`}>
              {profile?.is_verified ? 'Expediente verificado' : 'Verificación KYC pendiente'}
            </Text>
            <Text className="text-slate-700 dark:text-slate-300 text-xs mt-0.5 font-mono">
              {isJuridico ? 'RIF' : 'Cédula'}: {profile?.doc_type}-{profile?.doc_number}
            </Text>
          </View>
        </View>

        <View className="mb-4">
          <ThemeToggleButton variant="segmented" />
        </View>

        <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 mb-4">
          <Text className="text-slate-900 dark:text-white text-sm font-bold mb-3">1. Identificación</Text>
          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">
            {isJuridico ? 'Razón social' : 'Nombre completo'}
          </Text>
          <TextInput
            value={razonSocial}
            onChangeText={(t) => setRazonSocial(safeAlphanumeric(t, 120))}
            className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base text-slate-900 dark:text-white mb-4"
          />

          <PhoneInput
            areaCode={areaCode}
            phoneNumber={phoneNumber}
            onChangeAreaCode={setAreaCode}
            onChangePhoneNumber={setPhoneNumber}
          />
        </View>

        <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 mb-4">
          <Text className="text-slate-900 dark:text-white text-sm font-bold mb-3">2. Domicilio fiscal</Text>
          <SelectPicker
            label="Municipio"
            value={municipio}
            options={MUNICIPIO_OPTIONS}
            onChange={setMunicipio}
            searchPlaceholder="Buscar municipio de Aragua..."
          />

          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Parroquia</Text>
          <TextInput
            value={parroquia}
            onChangeText={(t) => setParroquia(safeAlphanumeric(t, 80))}
            placeholder="Madre María de San José"
            placeholderTextColor="#64748b"
            className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base text-slate-900 dark:text-white mb-3"
          />

          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Dirección fiscal (mínimo 10 caracteres)</Text>
          <TextInput
            value={direccionFiscal}
            onChangeText={(t) => setDireccionFiscal(safeAlphanumeric(t, 250))}
            multiline
            numberOfLines={3}
            className="min-h-[72px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-base text-slate-900 dark:text-white"
          />
        </View>

        {isJuridico && (
          <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 mb-4">
            <Text className="text-slate-900 dark:text-white text-sm font-bold mb-3">3. Representante legal</Text>
            <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Nombre completo</Text>
            <TextInput
              value={representanteLegal}
              onChangeText={(t) => setRepresentanteLegal(onlyLetters(t, 100))}
              className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base text-slate-900 dark:text-white mb-3"
            />
            <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Cédula del representante</Text>
            <TextInput
              value={cedulaRepresentante}
              onChangeText={(t) => setCedulaRepresentante(onlyNumbers(t, 10))}
              keyboardType="number-pad"
              className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base text-slate-900 dark:text-white font-mono"
            />
          </View>
        )}

        <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 mb-5">
          <Text className="text-slate-900 dark:text-white text-sm font-bold mb-2">
            Documento digitalizado KYC (máximo 5 MB)
          </Text>
          {uploadingDoc ? (
            <ActivityIndicator color="#f59e0b" className="my-6" />
          ) : rifDocumentUrl ? (
            <View className="items-center gap-2">
              <Image
                source={{ uri: rifDocumentUrl }}
                alt={`Documento ${isJuridico ? 'RIF' : 'Cédula'} cargado para verificación KYC`}
                accessibilityLabel={`Documento ${isJuridico ? 'RIF' : 'Cédula'} cargado para verificación KYC`}
                className="w-full h-40 rounded-xl bg-slate-100 dark:bg-slate-950"
                resizeMode="contain"
              />
              <ActionButton label="Reemplazar documento" variant="secondary" compact onPress={handlePickDocument} />
            </View>
          ) : (
            <Pressable
              onPress={handlePickDocument}
              accessibilityRole="button"
              className="min-h-[84px] border border-dashed border-amber-500/50 bg-slate-100/80 dark:bg-slate-800/50 p-5 rounded-xl items-center justify-center gap-1.5"
            >
              <SetaIcon name="upload" size={20} color="#f59e0b" />
              <Text className="text-amber-700 dark:text-amber-400 font-semibold text-xs">
                Adjuntar foto de {isJuridico ? 'RIF' : 'cédula'}
              </Text>
            </Pressable>
          )}
        </View>

        <View className="gap-2.5">
          <ActionButton label="Guardar expediente RITEA" loading={loading} onPress={handleSave} />
          <ActionButton
            label="Descargar certificado RITEA (PDF)"
            icon="download"
            variant="secondary"
            disabled={!profile?.is_verified}
            onPress={handleDownloadPdf}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
