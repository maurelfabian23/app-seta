// app/(admin)/recaudadores.tsx
import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { ScreenHeader } from '@/src/components/ScreenHeader';
import { IdentityDocInput } from '@/src/components/IdentityDocInput';
import { PhoneInput } from '@/src/components/PhoneInput';
import { PaginationBar } from '@/src/components/PaginationBar';
import { SelectPicker } from '@/src/components/SelectPicker';
import { ActionButton } from '@/src/components/ActionButton';
import { SetaIcon } from '@/src/components/SetaIcon';
import { adminService } from '@/src/services/adminService';
import { authService } from '@/src/services/auth';
import { MUNICIPIOS_ARAGUA, MUNICIPIO_OPTIONS } from '@/src/constants/theme';
import { showAlert } from '@/src/utils/alert';
import { onlyLetters, safeAlphanumeric } from '@/src/utils/inputSanitizers';
import { collectorRegistrationSchema, getFirstZodError } from '@/src/utils/validationSchemas';
import { DocType, UserProfile } from '@/src/types';
import { useRateLimit } from '@/src/hooks/useRateLimit';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';

export default function AdminRecaudadoresScreen() {
  const kb = useKeyboardAvoidance();
  const modalKb = useKeyboardAvoidance(true);
  const { runGuarded } = useRateLimit(2000);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [docType, setDocType] = useState<DocType>('V');
  const [docNumber, setDocNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [areaCode, setAreaCode] = useState('0412');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [municipio, setMunicipio] = useState<string>(MUNICIPIOS_ARAGUA[0]);
  const [direccion, setDireccion] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'fiscal' | 'cobrador'>('fiscal');
  const [badgeNumber, setBadgeNumber] = useState('');
  const pageSize = 10;

  const { data: collectorsRes, isLoading: loading, refetch } = useQuery({
    queryKey: ['admin-recaudadores', appliedSearch, page],
    queryFn: () =>
      adminService.getTaxpayersPaginated({
        role: 'collectors',
        search: appliedSearch,
        page,
        pageSize,
      }),
  });

  const items = collectorsRes?.items || [];
  const total = collectorsRes?.total || 0;

  const loadCollectors = useCallback(
    (targetPage = page) => {
      const nextSearch = search.trim();
      const sameParams = targetPage === page && nextSearch === appliedSearch;
      setAppliedSearch(nextSearch);
      setPage(targetPage);
      if (sameParams) refetch();
    },
    [search, page, appliedSearch, refetch]
  );

  const handleToggle = async (u: UserProfile) => {
    setTogglingId(u.id);
    try {
      const res = await adminService.toggleCollectorStatus(u.id, !u.is_active);
      showAlert(
        (res as any)?._queuedOffline
          ? 'Guardado en cola sin conexión'
          : u.is_active
          ? 'Cuenta desactivada'
          : 'Cuenta activada',
        (res as any)?._queuedOffline
          ? `El cambio de estatus de ${u.full_name} se guardó localmente y se aplicará al reconectarte.`
          : `${u.full_name} quedó ${u.is_active ? 'inactivo' : 'activo'}.`
      );
      if (!(res as any)?._queuedOffline) refetch();
    } catch (err: any) {
      showAlert('Error', err.message || 'No se pudo actualizar el estatus.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleRegister = async () => {
    await runGuarded(async () => {
      const validation = collectorRegistrationSchema.safeParse({
        doc_type: docType,
        doc_number: docNumber.trim(),
        full_name: fullName.trim(),
        phone_area_code: areaCode,
        phone_number: phoneNumber.trim(),
        municipio,
        direccion_fiscal: direccion.trim(),
        email: email.trim(),
        password,
        role,
        badge_number: badgeNumber.trim(),
      });
      if (!validation.success) {
        showAlert('Validación', getFirstZodError(validation.error));
        return;
      }

      setSaving(true);
      try {
        await authService.createCollectorAccount({
          ...validation.data,
          badge_number: validation.data.badge_number || undefined,
        });
        setModalOpen(false);
        setDocNumber(''); setFullName(''); setPhoneNumber(''); setDireccion(''); setEmail(''); setPassword(''); setBadgeNumber('');
        showAlert('Recaudador registrado', 'La cuenta fue creada y habilitada.');
        loadCollectors(1);
      } catch (err: any) {
        showAlert('Error al registrar', err.message || 'No se pudo crear la cuenta.');
      } finally {
        setSaving(false);
      }
    }, 'registrar recaudador');
  };

  return (
    <KeyboardAvoidingView
      behavior={kb.behavior}
      enabled={kb.enabled}
      style={kb.style}
      className="flex-1 bg-slate-50 dark:bg-[#0B1120]"
    >
      <ScreenHeader
        title="Recaudadores y fiscales"
        subtitle="Gestión de estatus y registro"
        fallbackRoute="/(admin)"
        rightSlot={
          <ActionButton label="Nuevo" icon="plus" compact onPress={() => setModalOpen(true)} />
        }
      />

      <FlatList
        data={items}
        keyExtractor={(u) => u.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        ListHeaderComponent={
          <View className="max-w-3xl w-full mx-auto mb-3">
            <View className="flex-row gap-2 mb-3">
              <TextInput
                value={search}
                onChangeText={setSearch}
                onSubmitEditing={() => loadCollectors(1)}
                placeholder="Buscar por nombre, cédula o correo"
                placeholderTextColor="#64748b"
                accessibilityLabel="Buscar recaudadores"
                className="flex-1 min-h-[44px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 text-sm text-slate-900 dark:text-white"
              />
              <ActionButton label="Buscar" compact onPress={() => loadCollectors(1)} />
            </View>
            {loading && <ActivityIndicator size="large" color="#f59e0b" className="my-6" />}
          </View>
        }
        ListEmptyComponent={
          !loading ? (
            <View className="max-w-3xl w-full mx-auto py-8 items-center border-y border-slate-200 dark:border-slate-800">
              <Text className="text-slate-600 dark:text-slate-400 text-xs">No hay recaudadores registrados.</Text>
            </View>
          ) : undefined
        }
        renderItem={({ item: u }) => (
          <View className="max-w-3xl w-full mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 mb-3">
            <View className="flex-row justify-between items-start mb-3">
              <View className="flex-1 mr-2">
                <Text className="text-slate-900 dark:text-white font-bold text-sm">{u.full_name}</Text>
                <Text className="text-amber-700 dark:text-amber-400 font-mono text-xs mt-0.5">
                  {u.doc_type}-{u.doc_number} | {u.role} {u.badge_number ? `| Placa ${u.badge_number}` : ''}
                </Text>
                <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
                  {u.email} | {u.phone_area_code}-{u.phone_number}
                </Text>
              </View>
              <View
                className={`px-2.5 py-0.5 rounded-full border ${
                  u.is_active ? 'bg-emerald-500/15 border-emerald-500/40' : 'bg-red-500/15 border-red-500/40'
                }`}
              >
                <Text className={`text-[10px] font-semibold ${u.is_active ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                  {u.is_active ? 'Activo' : 'Inactivo'}
                </Text>
              </View>
            </View>

            <ActionButton
              label={u.is_active ? 'Desactivar recaudador' : 'Activar recaudador'}
              variant={u.is_active ? 'danger' : 'success'}
              compact
              loading={togglingId === u.id}
              onPress={() => handleToggle(u)}
            />
          </View>
        )}
        ListFooterComponent={
          <View className="max-w-3xl w-full mx-auto">
            <PaginationBar page={page} pageSize={pageSize} total={total} loading={loading} onChangePage={(p) => loadCollectors(p)} />
          </View>
        }
      />

      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <KeyboardAvoidingView
          behavior={modalKb.behavior}
          enabled={modalKb.enabled}
          style={modalKb.style}
          className="flex-1 bg-black/75 justify-end"
        >
          <View className="bg-white dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 rounded-t-3xl p-5 max-h-[90%] max-w-2xl w-full mx-auto">
            <View className="flex-row justify-between items-center mb-3 pb-2 border-b border-slate-200 dark:border-slate-800">
              <Text className="text-slate-900 dark:text-white text-base font-bold">Registrar recaudador o fiscal</Text>
              <Pressable
                onPress={() => setModalOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Cerrar formulario"
                className="min-w-[40px] min-h-[40px] items-center justify-center"
              >
                <SetaIcon name="close" size={18} color="#94a3b8" />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              <IdentityDocInput
                docType={docType}
                docNumber={docNumber}
                onChangeDocType={setDocType}
                onChangeDocNumber={setDocNumber}
                restrictPersonType="natural"
                label="Cédula o pasaporte (V, E, P)"
              />

              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Nombre completo</Text>
              <TextInput
                value={fullName}
                onChangeText={(t) => setFullName(onlyLetters(t, 120))}
                placeholder="Luis Alberto Gómez"
                placeholderTextColor="#64748b"
                className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base text-slate-900 dark:text-white mb-4"
              />

              <PhoneInput
                areaCode={areaCode}
                phoneNumber={phoneNumber}
                onChangeAreaCode={setAreaCode}
                onChangePhoneNumber={setPhoneNumber}
              />

              <View className="flex-row gap-2 mb-4">
                <Pressable
                  onPress={() => setRole('fiscal')}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: role === 'fiscal' }}
                  className={`flex-1 min-h-[44px] rounded-xl border items-center justify-center ${
                    role === 'fiscal' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <Text className={`text-xs font-semibold ${role === 'fiscal' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Fiscal</Text>
                </Pressable>
                <Pressable
                  onPress={() => setRole('cobrador')}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: role === 'cobrador' }}
                  className={`flex-1 min-h-[44px] rounded-xl border items-center justify-center ${
                    role === 'cobrador' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <Text className={`text-xs font-semibold ${role === 'cobrador' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Cobrador</Text>
                </Pressable>
              </View>

              <View className="flex-row justify-between items-center mb-1">
                <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold">Número de placa</Text>
                <Text className="text-xs text-slate-600 dark:text-slate-400">Opcional</Text>
              </View>
              <TextInput
                value={badgeNumber}
                onChangeText={setBadgeNumber}
                placeholder="F-2026-08"
                placeholderTextColor="#64748b"
                className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base text-slate-900 dark:text-white font-mono mb-4"
              />

              <SelectPicker
                label="Municipio asignado"
                value={municipio}
                options={MUNICIPIO_OPTIONS}
                onChange={setMunicipio}
                searchPlaceholder="Buscar municipio de Aragua..."
              />

              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Dirección (mínimo 10 caracteres)</Text>
              <TextInput
                value={direccion}
                onChangeText={(t) => setDireccion(safeAlphanumeric(t, 250))}
                className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base text-slate-900 dark:text-white mb-4"
              />

              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Correo institucional</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base text-slate-900 dark:text-white mb-3"
              />

              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">Contraseña inicial</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                placeholder="Mínimo 8 caracteres, mayúscula, minúscula y número"
                placeholderTextColor="#64748b"
                className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 text-base text-slate-900 dark:text-white mb-5"
              />

              <ActionButton label="Registrar recaudador" loading={saving} onPress={handleRegister} />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
}
