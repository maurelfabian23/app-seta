// app/(admin)/usuarios.tsx
import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  TextInput,
  ScrollView,
  FlatList,
  Modal,
  Image,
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
import { SignedStorageImage } from '@/src/components/SignedStorageImage';
import { adminService } from '@/src/services/adminService';
import { MUNICIPIOS_ARAGUA, MUNICIPIO_OPTIONS, formatBs, getCategoryLabel, getPaymentStatusMeta, getTaxStatusMeta } from '@/src/constants/theme';
import { showAlert } from '@/src/utils/alert';
import { decimalAmount, onlyLetters, onlyNumbers, safeAlphanumeric } from '@/src/utils/inputSanitizers';
import { getFirstZodError, insituTaxpayerSchema } from '@/src/utils/validationSchemas';
import { DocType, PaymentRecord, TaxStatus, TaxpayerSummary, UserProfile } from '@/src/types';
import { useRateLimit } from '@/src/hooks/useRateLimit';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';

const STATUS_FILTERS: Array<{ key: string; label: string }> = [
  { key: 'all', label: 'Todos' },
  { key: 'solvente', label: 'Solvente' },
  { key: 'deudor', label: 'Deudor' },
  { key: 'sancionado', label: 'Sancionado' },
  { key: 'inactivo', label: 'Inactivo' },
  { key: 'en_revision', label: 'En revisión' },
];

const TAX_STATUS_OPTIONS: Array<{ key: TaxStatus; label: string }> = [
  { key: 'solvente', label: 'Solvente' },
  { key: 'deudor', label: 'Deudor' },
  { key: 'sancionado', label: 'Sancionado' },
  { key: 'inactivo', label: 'Inactivo' },
];

const MUNICIPIOS_SHORT = MUNICIPIOS_ARAGUA.slice(0, 12);

export default function AdminUsuariosScreen() {
  const kb = useKeyboardAvoidance();
  const modalKb = useKeyboardAvoidance(true);
  const { runGuarded } = useRateLimit(2000);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Modal Expediente 3 pestañas
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [modalTab, setModalTab] = useState<'datos' | 'resumen' | 'pagos'>('datos');
  const [summaryPeriod, setSummaryPeriod] = useState<'weekly' | 'monthly' | 'all'>('all');
  const [summary, setSummary] = useState<TaxpayerSummary | null>(null);
  const [userPayments, setUserPayments] = useState<Array<PaymentRecord & { obligation: any }>>([]);
  const [loadingTab, setLoadingTab] = useState(false);

  const [debtAmount, setDebtAmount] = useState('');
  const [debtDescription, setDebtDescription] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  // Modal Registro In Situ (sin auth ni correo/contraseña)
  const [insituOpen, setInsituOpen] = useState(false);
  const [inDocType, setInDocType] = useState<DocType>('V');
  const [inDocNumber, setInDocNumber] = useState('');
  const [inName, setInName] = useState('');
  const [inArea, setInArea] = useState('0412');
  const [inPhone, setInPhone] = useState('');
  const [inMunicipio, setInMunicipio] = useState<string>(MUNICIPIOS_ARAGUA[0]);
  const [inParroquia, setInParroquia] = useState('');
  const [inAddress, setInAddress] = useState('');
  const [inEmail, setInEmail] = useState('');
  const [inRepName, setInRepName] = useState('');
  const [inRepDoc, setInRepDoc] = useState('');

  const pageSize = 10;

  const { data: usersRes, isLoading: loading, refetch } = useQuery({
    queryKey: ['admin-usuarios', statusFilter, appliedSearch, page],
    queryFn: () =>
      adminService.getTaxpayersPaginated({
        role: 'all',
        status: statusFilter,
        search: appliedSearch,
        page,
        pageSize,
      }),
  });

  const users = usersRes?.items || [];
  const total = usersRes?.total || 0;

  const loadUsers = useCallback(
    (targetPage = page) => {
      const nextSearch = search.trim();
      const sameParams = targetPage === page && nextSearch === appliedSearch;
      setAppliedSearch(nextSearch);
      setPage(targetPage);
      if (sameParams) refetch();
    },
    [search, page, appliedSearch, refetch]
  );

  useEffect(() => {
    setPage(1);
  }, [statusFilter]);

  const openExpediente = (u: UserProfile) => {
    setSelectedUser(u);
    setModalTab('datos');
    setDebtAmount(u.assigned_debt ? String(u.assigned_debt) : '');
    setDebtDescription(u.debt_description || '');
    setSummary(null);
    setUserPayments([]);
  };

  const loadSummary = async (taxpayerId: string, period: 'weekly' | 'monthly' | 'all') => {
    setLoadingTab(true);
    try {
      const s = await adminService.getTaxpayerSummary(taxpayerId, period);
      setSummary(s);
    } catch (err: any) {
      showAlert('Error', err.message || 'No se pudo cargar el resumen.');
    } finally {
      setLoadingTab(false);
    }
  };

  const loadPaymentsHistory = async (taxpayerId: string) => {
    setLoadingTab(true);
    try {
      const list = await adminService.getTaxpayerPaymentsWithObligation(taxpayerId);
      setUserPayments(list);
    } catch (err: any) {
      showAlert('Error', err.message || 'No se pudo cargar el historial de pagos.');
    } finally {
      setLoadingTab(false);
    }
  };

  const switchTab = (next: 'datos' | 'resumen' | 'pagos') => {
    setModalTab(next);
    if (!selectedUser) return;
    if (next === 'resumen') loadSummary(selectedUser.id, summaryPeriod);
    if (next === 'pagos') loadPaymentsHistory(selectedUser.id);
  };

  const handleUpdateStatus = async (status: TaxStatus) => {
    if (!selectedUser) return;
    setBusyAction(true);
    try {
      const res = await adminService.updateTaxpayerStatus(selectedUser.id, status);
      const upd = { ...selectedUser, tax_status: status, is_active: status !== 'inactivo' };
      setSelectedUser(upd);
      showAlert(
        res?._queuedOffline ? 'Guardado en cola sin conexión' : 'Estatus actualizado',
        res?._queuedOffline
          ? `El cambio a "${status}" quedó en cola local y se sincronizará al reconectarte.`
          : `El contribuyente ahora figura como: ${status}.`
      );
      if (!res?._queuedOffline) refetch();
    } catch (err: any) {
      showAlert('Error', err.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleReviewKyc = async (status: TaxStatus, isVerified: boolean) => {
    if (!selectedUser) return;
    setBusyAction(true);
    try {
      const res = await adminService.reviewTaxpayerKyc(selectedUser.id, status, isVerified);
      const upd = { ...selectedUser, tax_status: status, is_verified: isVerified, ritea_completed: isVerified };
      setSelectedUser(upd);
      showAlert(
        res?._queuedOffline ? 'Guardado en cola sin conexión' : isVerified ? 'KYC aprobado' : 'KYC rechazado',
        res?._queuedOffline
          ? 'La revisión KYC se guardó localmente y se sincronizará al reconectarte.'
          : 'El estado de verificación fue actualizado.'
      );
      if (!res?._queuedOffline) refetch();
    } catch (err: any) {
      showAlert('Error', err.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleAssignDebt = async () => {
    if (!selectedUser) return;
    const amt = parseFloat(debtAmount.replace(',', '.'));
    if (isNaN(amt) || amt < 0) {
      showAlert('Monto inválido', 'Ingresa un monto igual o mayor a 0.');
      return;
    }
    setBusyAction(true);
    try {
      const res = await adminService.assignDebt(selectedUser.id, amt, debtDescription.trim());
      const upd = { ...selectedUser, assigned_debt: amt, debt_description: debtDescription.trim(), tax_status: (amt > 0 ? 'deudor' : 'solvente') as TaxStatus };
      setSelectedUser(upd);
      showAlert(
        res?._queuedOffline ? 'Guardado en cola sin conexión' : amt > 0 ? 'Deuda asignada' : 'Deuda eliminada',
        res?._queuedOffline
          ? `La asignación de deuda (${formatBs(amt)}) quedó en cola local y se sincronizará al reconectarte.`
          : `Deuda manual fijada en ${formatBs(amt)}.`
      );
      if (!res?._queuedOffline) refetch();
    } catch (err: any) {
      showAlert('Error', err.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handlePaymentAction = async (paymentId: string, action: 'approve' | 'reject') => {
    if (!selectedUser) return;
    setBusyAction(true);
    try {
      if (action === 'approve') {
        const res = await adminService.approvePayment(paymentId);
        showAlert(
          res._queuedOffline ? 'Guardado en cola sin conexión' : 'Pago aprobado',
          res._queuedOffline
            ? 'La aprobación del pago quedó en cola local y se aplicará al reconectarte.'
            : `Comprobante: ${res.receipt_serial}${Number(res.credit_generated) > 0 ? `\nSaldo a favor acreditado: ${formatBs(res.credit_generated)}` : ''}`
        );
        if (!res._queuedOffline) {
          await loadPaymentsHistory(selectedUser.id);
          refetch();
        }
      } else {
        const res = await adminService.rejectPayment(paymentId, 'Rechazado desde expediente del contribuyente.');
        showAlert(
          (res as any)?._queuedOffline ? 'Guardado en cola sin conexión' : 'Pago rechazado',
          (res as any)?._queuedOffline
            ? 'El rechazo del pago quedó en cola local y se enviará al reconectarte.'
            : 'Se notificó al contribuyente.'
        );
        if (!(res as any)?._queuedOffline) {
          await loadPaymentsHistory(selectedUser.id);
          refetch();
        }
      }
    } catch (err: any) {
      showAlert('Error', err.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateInsitu = async () => {
    await runGuarded(async () => {
      const validation = insituTaxpayerSchema.safeParse({
        doc_type: inDocType,
        doc_number: inDocNumber.trim(),
        full_name: inName.trim(),
        phone_area_code: inArea,
        phone_number: inPhone.trim(),
        municipio: inMunicipio,
        parroquia: inParroquia.trim(),
        direccion_fiscal: inAddress.trim(),
        email: inEmail.trim(),
        representante_legal: inRepName.trim(),
        cedula_representante: inRepDoc.trim(),
      });
      if (!validation.success) {
        showAlert('Validación', getFirstZodError(validation.error));
        return;
      }
      const v = validation.data;
      setBusyAction(true);
      try {
        const res = await adminService.createInsituTaxpayer({
          doc_type: v.doc_type,
          doc_number: v.doc_number,
          full_name: v.full_name,
          phone_area_code: v.phone_area_code,
          phone_number: v.phone_number,
          municipio: v.municipio,
          parroquia: v.parroquia || undefined,
          direccion_fiscal: v.direccion_fiscal,
          email: v.email || undefined,
          representante_legal: v.representante_legal || undefined,
          cedula_representante: v.cedula_representante || undefined,
        });
        setInsituOpen(false);
        setInDocNumber(''); setInName(''); setInPhone(''); setInParroquia(''); setInAddress(''); setInEmail(''); setInRepName(''); setInRepDoc('');
        const claimCode = (res as any)?.claim_code;
        showAlert(
          (res as any)?._queuedOffline ? 'Guardado en cola sin conexión' : 'Contribuyente in situ creado',
          (res as any)?._queuedOffline
            ? 'El registro in situ quedó en cola local y se creará automáticamente al reconectarte.'
            : claimCode
            ? `Ya puedes asignarle obligaciones y cobros sin cuenta.\n\nCódigo de activación (vigencia 30 días): ${claimCode}\nEntrégalo al contribuyente para vincular su cuenta digital.`
            : 'Ya puedes asignarle obligaciones y cobros sin cuenta de correo ni contraseña.'
        );
        if (!(res as any)?._queuedOffline) loadUsers(1);
      } catch (err: any) {
        showAlert('Error', err.message || 'No se pudo crear el contribuyente.');
      } finally {
        setBusyAction(false);
      }
    }, 'crear contribuyente');
  };

  const handleRegenerateClaimCode = async () => {
    if (!selectedUser) return;
    setBusyAction(true);
    try {
      const res = await adminService.regenerateInsituClaimCode(selectedUser.id);
      showAlert(
        'Código de activación generado',
        `Contribuyente: ${res.full_name} (${res.doc})\n\nCódigo: ${res.claim_code}\nVigencia: 30 días.\n\nEl contribuyente deberá ingresar este código al registrarse en la app.`
      );
    } catch (err: any) {
      showAlert('Error', err.message || 'No se pudo regenerar el código de activación.');
    } finally {
      setBusyAction(false);
    }
  };

  const isInsituJuridico = inDocType === 'J' || inDocType === 'G' || inDocType === 'C';

  const renderUserItem = ({ item: u }: { item: UserProfile }) => {
    const meta = getTaxStatusMeta(u.tax_status);
    const totalDebt = Number(u.pending_obligations_amount || 0) + Number(u.assigned_debt || 0);
    return (
      <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 mb-3">
        <View className="flex-row justify-between items-start mb-2">
          <View className="flex-1 mr-3">
            <Text className="text-slate-900 dark:text-white font-semibold text-sm">{u.full_name}</Text>
            <Text className="text-amber-700 dark:text-amber-400 font-mono text-xs mt-0.5">
              {u.doc_type}-{u.doc_number} · {u.role} {!u.has_auth_account ? '· In situ' : ''}
            </Text>
            <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
              {u.phone_area_code}-{u.phone_number} · {u.municipio}
            </Text>
          </View>
          <View className="items-end gap-1">
            <View className={`px-2.5 py-0.5 rounded-full border ${meta.bg} ${meta.border}`}>
              <Text className={`text-[11px] font-semibold ${meta.text}`}>{meta.label}</Text>
            </View>
            {Number(u.pending_payments_count) > 0 && (
              <Text className="text-amber-700 dark:text-amber-400 text-[11px] font-semibold">
                {u.pending_payments_count} pago(s) pend.
              </Text>
            )}
          </View>
        </View>

        <View className="flex-row justify-between items-center pt-2.5 border-t border-slate-200 dark:border-slate-800">
          <Text className="text-slate-600 dark:text-slate-400 text-xs font-mono">
            Deuda: <Text className="text-rose-400 font-bold">{formatBs(totalDebt)}</Text>
          </Text>
          <ActionButton
            label="Ver expediente"
            onPress={() => openExpediente(u)}
            compact
            accessibilityLabel={`Ver expediente de ${u.full_name}`}
          />
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      behavior={kb.behavior}
      enabled={kb.enabled}
      style={kb.style}
      className="flex-1 bg-slate-50 dark:bg-[#0B1120]"
    >
      <ScreenHeader
        title="Contribuyentes y cuentas"
        subtitle="Registro in situ, estatus, KYC y resumen"
        fallbackRoute="/(admin)"
        rightSlot={
          <ActionButton
            label="Nuevo"
            icon="plus"
            onPress={() => setInsituOpen(true)}
            compact
            accessibilityLabel="Registrar nuevo contribuyente"
          />
        }
      />

      <FlatList
        data={loading ? [] : users}
        keyExtractor={(u) => u.id}
        renderItem={renderUserItem}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="p-4 pb-12 max-w-3xl w-full mx-auto"
        ListHeaderComponent={
          <View className="mb-3">
            <View className="flex-row gap-2 mb-3">
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Buscar nombre, C.I./RIF o correo..."
                placeholderTextColor="#64748b"
                returnKeyType="search"
                onSubmitEditing={() => loadUsers(1)}
                accessibilityLabel="Buscar contribuyentes"
                className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 min-h-[44px] text-sm text-slate-900 dark:text-white"
              />
              <ActionButton
                label="Buscar"
                icon="search"
                onPress={() => loadUsers(1)}
                compact
                accessibilityLabel="Ejecutar búsqueda de contribuyentes"
              />
            </View>

            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={STATUS_FILTERS}
              keyExtractor={(item) => item.key}
              contentContainerClassName="gap-2 pb-1"
              renderItem={({ item: st }) => {
                const active = statusFilter === st.key;
                return (
                  <Pressable
                    onPress={() => { setStatusFilter(st.key); setPage(1); }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    className={`px-3.5 min-h-[36px] justify-center rounded-xl border ${
                      active ? 'bg-amber-600 border-amber-500' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>{st.label}</Text>
                  </Pressable>
                );
              }}
            />
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator size="large" color="#f59e0b" className="my-10" />
          ) : (
            <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 items-center">
              <Text className="text-slate-600 dark:text-slate-400 text-sm">No se encontraron contribuyentes con este filtro.</Text>
            </View>
          )
        }
        ListFooterComponent={
          <PaginationBar page={page} pageSize={pageSize} total={total} loading={loading} onChangePage={(p) => loadUsers(p)} />
        }
      />

      {/* Modal Registro In Situ */}
      <Modal visible={insituOpen} transparent animationType="slide" onRequestClose={() => setInsituOpen(false)}>
        <KeyboardAvoidingView
          behavior={modalKb.behavior}
          enabled={modalKb.enabled}
          style={modalKb.style}
          className="flex-1 bg-black/75 justify-end"
        >
          <View className="bg-white dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 rounded-t-3xl p-5 max-h-[92%] max-w-3xl w-full mx-auto">
            <View className="flex-row justify-between items-center mb-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <View className="flex-1 mr-3">
                <Text className="text-slate-900 dark:text-white text-base font-bold">Nuevo contribuyente in situ</Text>
                <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">No requiere correo ni contraseña para cobros en sitio</Text>
              </View>
              <Pressable
                onPress={() => setInsituOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Cerrar formulario in situ"
                className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 items-center justify-center"
              >
                <SetaIcon name="close" size={18} color="#94a3b8" />
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <IdentityDocInput
                docType={inDocType}
                docNumber={inDocNumber}
                onChangeDocType={setInDocType}
                onChangeDocNumber={setInDocNumber}
              />

              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">
                {isInsituJuridico ? 'Razón social *' : 'Nombres y apellidos *'}
              </Text>
              <TextInput
                value={inName}
                onChangeText={(t) => setInName(safeAlphanumeric(t, 120))}
                className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white mb-4"
              />

              <PhoneInput
                areaCode={inArea}
                phoneNumber={inPhone}
                onChangeAreaCode={setInArea}
                onChangePhoneNumber={setInPhone}
                label="Teléfono obligatorio *"
              />

              <SelectPicker
                label="Municipio *"
                value={inMunicipio}
                options={MUNICIPIO_OPTIONS}
                onChange={setInMunicipio}
                searchPlaceholder="Buscar municipio de Aragua..."
              />

              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">Domicilio fiscal obligatorio * (mín. 10)</Text>
              <TextInput
                value={inAddress}
                onChangeText={(t) => setInAddress(safeAlphanumeric(t, 250))}
                multiline
                className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white mb-3 min-h-[72px]"
              />

              <View className="flex-row justify-between items-center mb-1.5">
                <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold">Parroquia</Text>
                <Text className="text-[11px] text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">Opcional</Text>
              </View>
              <TextInput
                value={inParroquia}
                onChangeText={(t) => setInParroquia(safeAlphanumeric(t, 80))}
                className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white mb-3"
              />

              <View className="flex-row justify-between items-center mb-1.5">
                <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold">Correo electrónico</Text>
                <Text className="text-[11px] text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">Opcional</Text>
              </View>
              <TextInput
                value={inEmail}
                onChangeText={setInEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white mb-3"
              />

              {isInsituJuridico && (
                <View className="mb-3">
                  <View className="flex-row justify-between items-center mb-1.5">
                    <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold">Representante legal</Text>
                    <Text className="text-[11px] text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">Opcional</Text>
                  </View>
                  <TextInput value={inRepName} onChangeText={(t) => setInRepName(onlyLetters(t, 100))} className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white mb-2" />
                  <TextInput value={inRepDoc} onChangeText={(t) => setInRepDoc(onlyNumbers(t, 10))} keyboardType="number-pad" placeholder="Cédula representante (opcional)" placeholderTextColor="#64748b" className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white font-mono" />
                </View>
              )}

              <View className="mt-2 pb-4">
                <ActionButton
                  label="Registrar contribuyente in situ"
                  onPress={handleCreateInsitu}
                  loading={busyAction}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Expediente con 3 Pestañas */}
      <Modal visible={!!selectedUser} transparent animationType="slide" onRequestClose={() => setSelectedUser(null)}>
        <KeyboardAvoidingView
          behavior={modalKb.behavior}
          enabled={modalKb.enabled}
          style={modalKb.style}
          className="flex-1 bg-black/75 justify-end"
        >
          <View className="bg-white dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 rounded-t-3xl p-5 max-h-[92%] max-w-3xl w-full mx-auto">
            <View className="flex-row justify-between items-center mb-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <View className="flex-1 mr-3">
                <Text className="text-slate-900 dark:text-white text-base font-bold" numberOfLines={1}>{selectedUser?.full_name}</Text>
                <Text className="text-amber-700 dark:text-amber-400 font-mono text-xs mt-0.5">
                  {selectedUser?.doc_type}-{selectedUser?.doc_number} · Saldo a favor: {formatBs(selectedUser?.credit_balance || 0)}
                </Text>
              </View>
              <Pressable
                onPress={() => setSelectedUser(null)}
                accessibilityRole="button"
                accessibilityLabel="Cerrar expediente"
                className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 items-center justify-center"
              >
                <SetaIcon name="close" size={18} color="#94a3b8" />
              </Pressable>
            </View>

            {/* Tabs */}
            <View className="flex-row gap-2 mb-4">
              <Pressable
                onPress={() => switchTab('datos')}
                accessibilityRole="tab"
                accessibilityState={{ selected: modalTab === 'datos' }}
                className={`flex-1 min-h-[40px] rounded-xl border items-center justify-center ${modalTab === 'datos' ? 'bg-amber-600/20 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'}`}
              >
                <Text className={`text-xs font-semibold ${modalTab === 'datos' ? 'text-amber-700 dark:text-amber-400' : 'text-slate-600 dark:text-slate-400'}`}>Datos y KYC</Text>
              </Pressable>
              <Pressable
                onPress={() => switchTab('resumen')}
                accessibilityRole="tab"
                accessibilityState={{ selected: modalTab === 'resumen' }}
                className={`flex-1 min-h-[40px] rounded-xl border items-center justify-center ${modalTab === 'resumen' ? 'bg-amber-600/20 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'}`}
              >
                <Text className={`text-xs font-semibold ${modalTab === 'resumen' ? 'text-amber-700 dark:text-amber-400' : 'text-slate-600 dark:text-slate-400'}`}>Resumen</Text>
              </Pressable>
              <Pressable
                onPress={() => switchTab('pagos')}
                accessibilityRole="tab"
                accessibilityState={{ selected: modalTab === 'pagos' }}
                className={`flex-1 min-h-[40px] rounded-xl border items-center justify-center ${modalTab === 'pagos' ? 'bg-amber-600/20 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'}`}
              >
                <Text className={`text-xs font-semibold ${modalTab === 'pagos' ? 'text-amber-700 dark:text-amber-400' : 'text-slate-600 dark:text-slate-400'}`}>Historial pagos</Text>
              </Pressable>
            </View>

            {modalTab === 'datos' && selectedUser && (
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <View className="gap-3 pb-4">
                  <View className="bg-slate-100 dark:bg-slate-800/70 rounded-xl p-3.5 gap-1">
                    <Text className="text-slate-800 dark:text-slate-200 text-xs">Teléfono: {selectedUser.phone_area_code}-{selectedUser.phone_number}</Text>
                    <Text className="text-slate-800 dark:text-slate-200 text-xs">Domicilio: {selectedUser.municipio}, {selectedUser.direccion_fiscal}</Text>
                    <Text className="text-slate-600 dark:text-slate-400 text-xs">Correo: {selectedUser.email || 'Sin cuenta auth (in situ)'}</Text>
                  </View>

                  <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold">Gestión de estatus</Text>
                  <FlatList
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    data={TAX_STATUS_OPTIONS}
                    keyExtractor={(st) => st.key}
                    contentContainerClassName="gap-2"
                    renderItem={({ item: st }) => {
                      const active = selectedUser.tax_status === st.key;
                      return (
                        <Pressable
                          disabled={busyAction}
                          onPress={() => handleUpdateStatus(st.key)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active, disabled: busyAction }}
                          className={`px-3.5 min-h-[40px] justify-center rounded-xl border ${
                            active ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                          }`}
                        >
                          <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>{st.label}</Text>
                        </Pressable>
                      );
                    }}
                  />

                  {!selectedUser.has_auth_account && (
                    <ActionButton
                      label="Generar código de activación in-situ"
                      icon="shield"
                      variant="secondary"
                      compact
                      disabled={busyAction}
                      onPress={handleRegenerateClaimCode}
                    />
                  )}

                  <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mt-1">Verificación KYC</Text>
                  {selectedUser.rif_document_url ? (
                    <SignedStorageImage
                      bucket="kyc_documents"
                      pathOrUrl={selectedUser.rif_document_url}
                      alt={`Documento RIF de ${selectedUser.full_name}`}
                      accessibilityLabel={`Documento RIF de ${selectedUser.full_name}`}
                      className="w-full h-40 rounded-xl bg-slate-100 dark:bg-slate-950"
                      resizeMode="contain"
                    />
                  ) : (
                    <Text className="text-slate-600 dark:text-slate-400 text-xs">Sin documento KYC adjunto aún.</Text>
                  )}
                  <View className="flex-row gap-2">
                    <View className="flex-1">
                      <ActionButton
                        label="Aprobar KYC"
                        icon="check"
                        variant="success"
                        compact
                        disabled={busyAction}
                        onPress={() => handleReviewKyc('solvente', true)}
                      />
                    </View>
                    <View className="flex-1">
                      <ActionButton
                        label="Rechazar"
                        icon="close"
                        variant="danger"
                        compact
                        disabled={busyAction}
                        onPress={() => handleReviewKyc('deudor', false)}
                      />
                    </View>
                  </View>

                  <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mt-2">Asignación de deuda manual</Text>
                  <TextInput
                    value={debtAmount}
                    onChangeText={(t) => setDebtAmount(decimalAmount(t))}
                    keyboardType="numeric"
                    placeholder="0.00"
                    placeholderTextColor="#64748b"
                    className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white font-mono"
                  />
                  <TextInput
                    value={debtDescription}
                    onChangeText={(t) => setDebtDescription(safeAlphanumeric(t, 200))}
                    placeholder="Descripción de la deuda..."
                    placeholderTextColor="#64748b"
                    className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white"
                  />
                  <ActionButton
                    label="Guardar deuda manual"
                    variant="danger"
                    onPress={handleAssignDebt}
                    loading={busyAction}
                  />
                </View>
              </ScrollView>
            )}

            {modalTab === 'resumen' && selectedUser && (
              <FlatList
                data={summary && !loadingTab ? summary.breakdown_by_category : []}
                keyExtractor={(b) => b.category}
                contentContainerClassName="pb-4"
                ListHeaderComponent={
                  <View>
                    <View className="flex-row gap-2 mb-4">
                      <Pressable
                        onPress={() => { setSummaryPeriod('weekly'); loadSummary(selectedUser.id, 'weekly'); }}
                        accessibilityRole="button"
                        className={`flex-1 min-h-[38px] rounded-xl border items-center justify-center ${summaryPeriod === 'weekly' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'}`}
                      >
                        <Text className={`text-xs font-semibold ${summaryPeriod === 'weekly' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Semanal</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => { setSummaryPeriod('monthly'); loadSummary(selectedUser.id, 'monthly'); }}
                        accessibilityRole="button"
                        className={`flex-1 min-h-[38px] rounded-xl border items-center justify-center ${summaryPeriod === 'monthly' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'}`}
                      >
                        <Text className={`text-xs font-semibold ${summaryPeriod === 'monthly' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Mensual</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => { setSummaryPeriod('all'); loadSummary(selectedUser.id, 'all'); }}
                        accessibilityRole="button"
                        className={`flex-1 min-h-[38px] rounded-xl border items-center justify-center ${summaryPeriod === 'all' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'}`}
                      >
                        <Text className={`text-xs font-semibold ${summaryPeriod === 'all' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Histórico</Text>
                      </Pressable>
                    </View>

                    {loadingTab ? (
                      <ActivityIndicator color="#f59e0b" className="my-6" />
                    ) : summary ? (
                      <View className="mb-3">
                        <View className="flex-row gap-2 mb-3">
                          <View className="flex-1 bg-slate-100 dark:bg-slate-800 rounded-xl p-3">
                            <Text className="text-slate-600 dark:text-slate-400 text-xs">Pagados ({summary.paid_count})</Text>
                            <Text className="text-emerald-700 dark:text-emerald-400 font-bold font-mono text-sm mt-0.5">{formatBs(summary.paid_total)}</Text>
                          </View>
                          <View className="flex-1 bg-slate-100 dark:bg-slate-800 rounded-xl p-3">
                            <Text className="text-slate-600 dark:text-slate-400 text-xs">Pendiente</Text>
                            <Text className="text-amber-700 dark:text-amber-400 font-bold font-mono text-sm mt-0.5">{formatBs(summary.pending_total)}</Text>
                          </View>
                        </View>
                        <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">Desglose por tipo de tributo</Text>
                      </View>
                    ) : null}
                  </View>
                }
                ListEmptyComponent={
                  !loadingTab && summary ? (
                    <Text className="text-slate-600 dark:text-slate-400 text-xs py-2">Sin movimientos en este período.</Text>
                  ) : undefined
                }
                renderItem={({ item: b }) => (
                  <View className="bg-slate-100 dark:bg-slate-800/70 rounded-xl p-3 mb-2 flex-row justify-between items-center">
                    <View className="flex-1 mr-2">
                      <Text className="text-slate-900 dark:text-white font-semibold text-xs">{getCategoryLabel(b.category)}</Text>
                      <Text className="text-slate-600 dark:text-slate-400 text-[11px]">{b.count} obligación(es)</Text>
                    </View>
                    <View className="items-end">
                      <Text className="text-emerald-700 dark:text-emerald-400 font-mono text-xs font-semibold">Pag: {formatBs(b.paid_amount)}</Text>
                      <Text className="text-amber-700 dark:text-amber-400 font-mono text-[11px]">Pend: {formatBs(b.pending_amount)}</Text>
                    </View>
                  </View>
                )}
              />
            )}

            {modalTab === 'pagos' && selectedUser && (
              <FlatList
                data={loadingTab ? [] : userPayments}
                keyExtractor={(p) => p.id}
                contentContainerClassName="pb-4"
                ListEmptyComponent={
                  loadingTab ? (
                    <ActivityIndicator color="#f59e0b" className="my-6" />
                  ) : (
                    <Text className="text-slate-600 dark:text-slate-400 text-xs text-center py-6">Sin pagos registrados.</Text>
                  )
                }
                renderItem={({ item: p }) => {
                  const meta = getPaymentStatusMeta(p.status);
                  return (
                    <View className="bg-slate-100 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 rounded-xl p-3 mb-2.5">
                      <View className="flex-row justify-between items-start mb-1">
                        <View className="flex-1 mr-2">
                          <Text className="text-amber-700 dark:text-amber-400 font-mono text-[11px]">
                            {p.obligation?.planilla_code} · {getCategoryLabel(p.obligation?.category || 'tfr')}
                          </Text>
                          <Text className="text-slate-900 dark:text-white font-semibold text-xs mt-0.5">{p.obligation?.concept || 'Pago'}</Text>
                          <Text className="text-slate-600 dark:text-slate-400 text-[11px] font-mono mt-0.5">
                            Ref: {p.reference_number} · {p.payment_date}
                          </Text>
                        </View>
                        <View className="items-end">
                          <Text className="text-slate-900 dark:text-white font-bold font-mono text-xs">{formatBs(p.amount)}</Text>
                          <View className={`px-2 py-0.5 rounded-full border mt-1 ${meta.bg} ${meta.border}`}>
                            <Text className={`text-[10px] font-semibold ${meta.text}`}>{meta.label}</Text>
                          </View>
                        </View>
                      </View>
                      {p.status === 'pending' && (
                        <View className="flex-row gap-2 mt-2.5">
                          <View className="flex-1">
                            <ActionButton
                              label="Aprobar"
                              icon="check"
                              variant="success"
                              compact
                              disabled={busyAction}
                              onPress={() => handlePaymentAction(p.id, 'approve')}
                            />
                          </View>
                          <View className="flex-1">
                            <ActionButton
                              label="Rechazar"
                              icon="close"
                              variant="danger"
                              compact
                              disabled={busyAction}
                              onPress={() => handlePaymentAction(p.id, 'reject')}
                            />
                          </View>
                        </View>
                      )}
                    </View>
                  );
                }}
              />
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
}
