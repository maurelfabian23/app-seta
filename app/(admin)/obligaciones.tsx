// app/(admin)/obligaciones.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  ActivityIndicator,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ScreenHeader } from '@/src/components/ScreenHeader';
import { DateMaskedInput } from '@/src/components/DateMaskedInput';
import { PaginationBar } from '@/src/components/PaginationBar';
import { SelectPicker } from '@/src/components/SelectPicker';
import { ActionButton } from '@/src/components/ActionButton';
import { SetaIcon } from '@/src/components/SetaIcon';
import { obligationService } from '@/src/services/obligationService';
import { adminService } from '@/src/services/adminService';
import { taxService, calculateTaxAmountBs } from '@/src/services/taxService';
import { BANCO_OPTIONS, TAX_CATEGORIES, TAX_CATEGORY_OPTIONS, formatBs, getCategoryLabel, getObligationStatusMeta } from '@/src/constants/theme';
import { showAlert } from '@/src/utils/alert';
import { decimalAmount, formatISOToDDMMYYYY, getTodayISO, onlyNumbers, parseDDMMYYYYToISO, safeAlphanumeric } from '@/src/utils/inputSanitizers';
import { getFirstZodError, obligationCreateSchema } from '@/src/utils/validationSchemas';
import { Obligation, PaymentMethod, TaxCatalogItem, TaxCategory, UserProfile } from '@/src/types';
import { useRateLimit } from '@/src/hooks/useRateLimit';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';

const OBL_STATUS_FILTERS: Array<{ key: string; label: string }> = [
  { key: 'all', label: 'Todos' },
  { key: 'pending', label: 'Pendiente' },
  { key: 'partial', label: 'Parcial' },
  { key: 'expired', label: 'Vencida' },
  { key: 'paid', label: 'Pagada' },
];

const CATEGORY_FILTER_OPTIONS = [
  { key: 'all', label: 'Todas las categorías' },
  ...TAX_CATEGORIES.map((c) => ({ key: c.key, label: c.label })),
];

const INSITU_METHOD_OPTIONS = [
  { value: 'efectivo', label: 'Efectivo' },
  { value: 'pos', label: 'Punto de venta' },
  { value: 'pago_movil', label: 'Pago móvil' },
  { value: 'transferencia', label: 'Transferencia' },
];

export default function AdminObligacionesScreen() {
  const queryClient = useQueryClient();
  const kb = useKeyboardAvoidance();
  const modalKb = useKeyboardAvoidance(true);
  const { runGuarded } = useRateLimit(2000);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  // Modal crear obligación
  const [createOpen, setCreateOpen] = useState(false);
  const [taxpayers, setTaxpayers] = useState<UserProfile[]>([]);
  const [catalog, setCatalog] = useState<TaxCatalogItem[]>([]);
  const [bcvRate, setBcvRate] = useState(45.5);

  const [selectedTpId, setSelectedTpId] = useState('');
  const [createCategory, setCreateCategory] = useState<TaxCategory>('tfr');
  const [selectedConceptId, setSelectedConceptId] = useState('');
  const [calcInput, setCalcInput] = useState('1');
  const [formulaValues, setFormulaValues] = useState<Record<string, string>>({});
  const [concept, setConcept] = useState('');
  const [amount, setAmount] = useState('');
  const [issuedAtDisplay, setIssuedAtDisplay] = useState(formatISOToDDMMYYYY(getTodayISO()));
  const [dueDateDisplay, setDueDateDisplay] = useState(formatISOToDDMMYYYY(getTodayISO(15)));
  const [registerPaymentNow, setRegisterPaymentNow] = useState(false);
  const [period, setPeriod] = useState('');
  const [referenceCode, setReferenceCode] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('efectivo');
  const [bankCode, setBankCode] = useState('0102');
  const [saving, setSaving] = useState(false);

  // Modal gestión mora / vencimiento
  const [manageObl, setManageObl] = useState<Obligation | null>(null);
  const [lateFeeInput, setLateFeeInput] = useState('');
  const [newDueDisplay, setNewDueDisplay] = useState(formatISOToDDMMYYYY(getTodayISO(15)));
  const pageSize = 10;

  const { data: oblRes, isLoading: loading } = useQuery({
    queryKey: ['admin-obligaciones', statusFilter, catFilter, appliedSearch, page],
    queryFn: () =>
      obligationService.getObligationsPaginated({
        status: statusFilter,
        category: catFilter,
        search: appliedSearch,
        page,
        pageSize,
      }),
  });

  const items = oblRes?.items || [];
  const total = oblRes?.total || 0;

  const openCreateModal = async () => {
    setCreateOpen(true);
    try {
      const [tpRes, catRes, setRes] = await Promise.all([
        adminService.getTaxpayersPaginated({ role: 'contribuyente', page: 1, pageSize: 50 }),
        taxService.getCatalog(true),
        taxService.getTaxSettings(),
      ]);
      setTaxpayers(tpRes.items || []);
      setCatalog(catRes || []);
      setBcvRate(setRes.bcv_rate || 45.5);
      if (tpRes.items?.[0]) setSelectedTpId(tpRes.items[0].id);
    } catch (_) {}
  };

  const filteredCatalog = catalog.filter((c) => c.category === createCategory);
  const selectedConceptObj = filteredCatalog.find((c) => c.id === selectedConceptId) || null;
  const activeFormulaVars =
    selectedConceptObj?.calculation_type === 'formula'
      ? selectedConceptObj.formula_variables || []
      : [];

  const taxpayerOptions = taxpayers.map((t) => ({
    value: t.id,
    label: t.full_name,
    subtitle: `${t.doc_type}-${t.doc_number}`,
  }));
  const catalogOptions = filteredCatalog.map((c) => ({
    value: c.id,
    label: c.name,
    subtitle: c.code,
  }));

  const recalcFromConcept = (
    c: TaxCatalogItem,
    inputNum: number,
    fVals: Record<string, string>
  ) => {
    const parsedF: Record<string, number> = {};
    Object.entries(fVals).forEach(([k, v]) => {
      parsedF[k] = parseFloat(String(v).replace(',', '.')) || 0;
    });
    const calc = calculateTaxAmountBs(c, inputNum, bcvRate, parsedF);
    setAmount(calc.totalInBs > 0 ? calc.totalInBs.toFixed(2) : '');
    setConcept(`${c.name} (${calc.formulaDescription})`.slice(0, 195));
  };

  const pickConcept = (c: TaxCatalogItem) => {
    setSelectedConceptId(c.id);
    const initF: Record<string, string> = {};
    (c.formula_variables || []).forEach((v) => {
      initF[v.key] = String(v.default_value ?? 0);
    });
    setFormulaValues(initF);
    const base = c.calculation_type === 'percentage' ? 1000 : 1;
    setCalcInput(String(base));
    recalcFromConcept(c, base, initF);
  };

  const handleCalcInputChange = (text: string) => {
    const clean = decimalAmount(text);
    setCalcInput(clean);
    if (selectedConceptObj) {
      recalcFromConcept(selectedConceptObj, parseFloat(clean) || 0, formulaValues);
    }
  };

  const handleFormulaVarChange = (key: string, text: string) => {
    const clean = decimalAmount(text, 4);
    const next = { ...formulaValues, [key]: clean };
    setFormulaValues(next);
    if (selectedConceptObj) {
      recalcFromConcept(selectedConceptObj, parseFloat(calcInput) || 0, next);
    }
  };

  const handleCreate = async () => {
    await runGuarded(async () => {
      const amtNum = parseFloat(amount.replace(',', '.')) || 0;
      const val = obligationCreateSchema.safeParse({
        taxpayer_id: selectedTpId,
        category: createCategory,
        concept: concept.trim(),
        amount: amtNum,
        issued_at_display: issuedAtDisplay,
        due_date_display: dueDateDisplay,
        register_payment_now: registerPaymentNow,
        period: registerPaymentNow ? period.trim() : '',
        reference_code: registerPaymentNow ? referenceCode.trim() : '',
        payment_method: paymentMethod,
        bank_code: bankCode,
      });
      if (!val.success) {
        showAlert('Validación', getFirstZodError(val.error));
        return;
      }

      const issuedISO = parseDDMMYYYYToISO(issuedAtDisplay)!;
      const dueISO = parseDDMMYYYYToISO(dueDateDisplay)!;
      setSaving(true);
      try {
        const res = await obligationService.createObligationAdmin({
          taxpayerId: selectedTpId,
          catalogItemId: selectedConceptId || null,
          category: createCategory,
          concept: concept.trim(),
          amount: amtNum,
          issuedAtISO: issuedISO,
          dueDateISO: dueISO,
          registerPaymentNow,
          period: registerPaymentNow ? period.trim() || null : null,
          referenceCode: registerPaymentNow ? referenceCode.trim() || null : null,
          paymentMethod,
          bankCode: registerPaymentNow ? bankCode : null,
        });
        setCreateOpen(false);
        setSelectedConceptId(''); setConcept(''); setAmount(''); setPeriod(''); setReferenceCode(''); setRegisterPaymentNow(false);
        if ((res as any)?._queuedOffline) {
          showAlert(
            'Guardado en cola sin conexión',
            'La emisión de la obligación quedó en cola local y se registrará automáticamente al reconectarte.'
          );
        } else {
          showAlert(
            registerPaymentNow ? 'Obligación y pago in situ registrados' : 'Obligación creada',
            `Planilla ${res.planilla_code} emitida correctamente.`
          );
        }
        setPage(1);
        await queryClient.invalidateQueries({ queryKey: ['admin-obligaciones'] });
        await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      } catch (err: any) {
        showAlert('Error', err.message || 'No se pudo emitir la obligación.');
      } finally {
        setSaving(false);
      }
    }, 'crear obligación');
  };

  const handleApplyLateFee = async () => {
    if (!manageObl) return;
    const fee = parseFloat(lateFeeInput) || 0;
    const dueISO = parseDDMMYYYYToISO(newDueDisplay);
    if (!dueISO) {
      showAlert('Fecha inválida', 'Usa formato DD/MM/AAAA para la nueva fecha.');
      return;
    }
    setSaving(true);
    try {
      const res = await obligationService.applyLateFee(manageObl.id, fee, dueISO);
      setManageObl(null);
      showAlert(
        (res as any)?._queuedOffline ? 'Guardado en cola sin conexión' : 'Actualizado',
        (res as any)?._queuedOffline
          ? 'El recargo o prórroga se guardó localmente y se aplicará automáticamente al reconectarte.'
          : 'Se aplicó el recargo o prórroga y se notificó al contribuyente.'
      );
      await queryClient.invalidateQueries({ queryKey: ['admin-obligaciones'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    } catch (err: any) {
      showAlert('Error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (obl: Obligation) => {
    showAlert('Anular obligación', `¿Seguro que deseas anular ${obl.planilla_code}?`, [
      { text: 'No', style: 'cancel' },
      {
        text: 'Sí, anular',
        style: 'destructive',
        onPress: async () => {
          try {
            const res = await obligationService.cancelObligation(obl.id);
            if (res?._queuedOffline) {
              showAlert(
                'Guardado en cola sin conexión',
                `La anulación de ${obl.planilla_code} se guardó localmente y se sincronizará al reconectarte.`
              );
            }
            await queryClient.invalidateQueries({ queryKey: ['admin-obligaciones'] });
            await queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
          } catch (e: any) {
            showAlert('Error', e.message);
          }
        },
      },
    ]);
  };

  const renderObligationItem = ({ item: obl }: { item: Obligation }) => {
    const meta = getObligationStatusMeta(obl.status);
    return (
      <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 mb-3">
        <View className="flex-row justify-between items-start mb-1.5">
          <View className="flex-1 mr-3">
            <Text className="text-amber-700 dark:text-amber-400 font-mono text-xs font-semibold">
              {obl.planilla_code} · {getCategoryLabel(obl.category)}
            </Text>
            <Text className="text-slate-900 dark:text-white font-semibold text-sm mt-0.5">{obl.concept}</Text>
            <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
              {obl.taxpayer_name} ({obl.taxpayer_doc})
            </Text>
          </View>
          <View className={`px-2.5 py-0.5 rounded-full border ${meta.bg} ${meta.border}`}>
            <Text className={`text-[11px] font-semibold ${meta.text}`}>{meta.label}</Text>
          </View>
        </View>

        <View className="flex-row justify-between items-center pt-2.5 border-t border-slate-200 dark:border-slate-800 mt-1.5">
          <Text className="text-slate-600 dark:text-slate-400 text-xs font-mono">
            Emisión: {obl.issued_at} | Vence: {obl.due_date}
          </Text>
          <Text className="text-slate-900 dark:text-white font-bold font-mono text-sm">{formatBs(obl.amount)}</Text>
        </View>

        {obl.status !== 'paid' && obl.status !== 'rejected' && (
          <View className="flex-row gap-2 mt-3">
            <View className="flex-1">
              <ActionButton
                label={obl.status === 'expired' ? 'Mora / Prórroga' : 'Gestionar'}
                variant="secondary"
                compact
                onPress={() => {
                  setManageObl(obl);
                  setLateFeeInput('0');
                  setNewDueDisplay(formatISOToDDMMYYYY(getTodayISO(15)));
                }}
              />
            </View>
            <ActionButton
              label="Anular"
              variant="danger"
              compact
              onPress={() => handleCancel(obl)}
            />
          </View>
        )}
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
        title="Obligaciones tributarias"
        subtitle="Listado paginado, vencimientos y cobro in situ"
        fallbackRoute="/(admin)"
        rightSlot={
          <ActionButton
            label="Emitir"
            icon="plus"
            onPress={openCreateModal}
            compact
            accessibilityLabel="Emitir nueva obligación tributaria"
          />
        }
      />

      <FlatList
        data={loading ? [] : items}
        keyExtractor={(obl) => obl.id}
        renderItem={renderObligationItem}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="p-4 pb-12 max-w-3xl w-full mx-auto"
        ListHeaderComponent={
          <View className="mb-3">
            <View className="flex-row gap-2 mb-3">
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Buscar planilla, concepto o contribuyente..."
                placeholderTextColor="#64748b"
                returnKeyType="search"
                onSubmitEditing={() => {
                  setAppliedSearch(search.trim());
                  setPage(1);
                }}
                accessibilityLabel="Buscar obligaciones"
                className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 min-h-[44px] text-sm text-slate-900 dark:text-white"
              />
              <ActionButton
                label="Buscar"
                icon="search"
                onPress={() => {
                  setAppliedSearch(search.trim());
                  setPage(1);
                }}
                compact
              />
            </View>

            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={OBL_STATUS_FILTERS}
              keyExtractor={(st) => st.key}
              className="mb-2"
              contentContainerClassName="gap-2"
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

            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={TAX_CATEGORIES}
              keyExtractor={(c) => c.key}
              contentContainerClassName="gap-2 pb-1"
              ListHeaderComponent={
                <Pressable
                  onPress={() => { setCatFilter('all'); setPage(1); }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: catFilter === 'all' }}
                  className={`px-3.5 min-h-[36px] justify-center rounded-xl border ${
                    catFilter === 'all' ? 'bg-sky-600 border-sky-500' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <Text className={`text-xs font-semibold ${catFilter === 'all' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Todas las categorías</Text>
                </Pressable>
              }
              renderItem={({ item: c }) => {
                const active = catFilter === c.key;
                return (
                  <Pressable
                    onPress={() => { setCatFilter(c.key); setPage(1); }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    className={`px-3.5 min-h-[36px] justify-center rounded-xl border ${
                      active ? 'bg-sky-600 border-sky-500' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>{c.label}</Text>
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
              <Text className="text-slate-600 dark:text-slate-400 text-sm">No hay obligaciones para estos filtros.</Text>
            </View>
          )
        }
        ListFooterComponent={
          <PaginationBar page={page} pageSize={pageSize} total={total} loading={loading} onChangePage={(p) => setPage(p)} />
        }
      />

      {/* Modal Emitir Obligación */}
      <Modal visible={createOpen} transparent animationType="slide" onRequestClose={() => setCreateOpen(false)}>
        <KeyboardAvoidingView
          behavior={modalKb.behavior}
          enabled={modalKb.enabled}
          style={modalKb.style}
          className="flex-1 bg-black/75 justify-end"
        >
          <View className="bg-white dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 rounded-t-3xl p-5 max-h-[92%] max-w-3xl w-full mx-auto">
            <View className="flex-row justify-between items-center mb-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <Text className="text-slate-900 dark:text-white text-base font-bold">Emitir obligación tributaria</Text>
              <Pressable
                onPress={() => setCreateOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Cerrar formulario de emisión"
                className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 items-center justify-center"
              >
                <SetaIcon name="close" size={18} color="#94a3b8" />
              </Pressable>
            </View>

            <FlatList
              data={activeFormulaVars}
              keyExtractor={(v) => v.key}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              ListHeaderComponent={
                <View>
                  <SelectPicker
                    label="1. Contribuyente *"
                    placeholder="Selecciona un contribuyente..."
                    value={selectedTpId}
                    options={taxpayerOptions}
                    onChange={setSelectedTpId}
                    searchPlaceholder="Buscar por nombre o C.I./RIF..."
                  />

                  <SelectPicker
                    label="2. Categoría *"
                    value={createCategory}
                    options={TAX_CATEGORY_OPTIONS}
                    onChange={(val) => {
                      setCreateCategory(val as TaxCategory);
                      setSelectedConceptId('');
                      setFormulaValues({});
                    }}
                    searchable={false}
                  />

                  <SelectPicker
                    label="3. Concepto del catálogo"
                    optional
                    placeholder="Elegir concepto predefinido..."
                    value={selectedConceptId}
                    options={catalogOptions}
                    onChange={(id) => {
                      const found = filteredCatalog.find((c) => c.id === id);
                      if (found) pickConcept(found);
                    }}
                    searchPlaceholder="Buscar concepto..."
                  />

                  {selectedConceptObj && selectedConceptObj.calculation_type !== 'formula' && (
                    <View className="mb-3">
                      <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">
                        {selectedConceptObj.calculation_type === 'percentage'
                          ? `Base imponible manual (Bs.) (${(selectedConceptObj.rate_value * 100).toFixed(2)}%)`
                          : `Cantidad (${selectedConceptObj.unit_name})`}
                      </Text>
                      <TextInput
                        value={calcInput}
                        onChangeText={handleCalcInputChange}
                        keyboardType="numeric"
                        placeholder={selectedConceptObj.calculation_type === 'percentage' ? '1000.00' : '1'}
                        placeholderTextColor="#64748b"
                        className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white font-mono"
                      />
                    </View>
                  )}

                  {selectedConceptObj?.calculation_type === 'formula' && (
                    <View className="bg-slate-100 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-3 mb-2">
                      <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold mb-0.5">
                        Fórmula del concepto
                      </Text>
                      <Text className="text-sky-700 dark:text-sky-300 font-mono text-xs">
                        {selectedConceptObj.formula_expression}
                      </Text>
                    </View>
                  )}
                </View>
              }
              renderItem={({ item: v }) => (
                <View className="mb-2.5">
                  <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1">
                    {v.label} ({v.key})
                  </Text>
                  <TextInput
                    value={formulaValues[v.key] ?? ''}
                    onChangeText={(t) => handleFormulaVarChange(v.key, t)}
                    keyboardType="numeric"
                    placeholder={String(v.default_value)}
                    placeholderTextColor="#64748b"
                    className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white font-mono"
                  />
                </View>
              )}
              ListFooterComponent={
                <View>
                  <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">Descripción / Concepto *</Text>
                  <TextInput value={concept} onChangeText={(t) => setConcept(safeAlphanumeric(t, 200))} className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white mb-3" />

                  <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">Monto (Bs.) *</Text>
                  <TextInput value={amount} onChangeText={(t) => setAmount(decimalAmount(t))} keyboardType="numeric" className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-amber-700 dark:text-amber-400 font-bold font-mono mb-3" />

                  <DateMaskedInput label="Fecha de emisión *" value={issuedAtDisplay} onChange={setIssuedAtDisplay} />
                  <DateMaskedInput label="Fecha de vencimiento *" value={dueDateDisplay} onChange={setDueDateDisplay} />

                  {/* Toggle pago in situ: oculta Referencia y Período si está apagado (se envían en null) */}
                  <Pressable
                    onPress={() => setRegisterPaymentNow(!registerPaymentNow)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: registerPaymentNow }}
                    className={`p-3.5 rounded-xl border flex-row items-center gap-3 my-3 ${registerPaymentNow ? 'bg-emerald-500/15 border-emerald-500/50' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'}`}
                  >
                    <View className={`w-6 h-6 rounded border items-center justify-center ${registerPaymentNow ? 'bg-emerald-600 border-emerald-400' : 'border-slate-500'}`}>
                      {registerPaymentNow && <SetaIcon name="check" size={14} color="#ffffff" />}
                    </View>
                    <View className="flex-1">
                      <Text className="text-slate-900 dark:text-white text-xs font-bold">Registrar pago in situ ahora</Text>
                      <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
                        {registerPaymentNow ? 'Se aprobará el pago y emitirá comprobante inmediato.' : 'Referencia y período se ocultan y se envían vacíos.'}
                      </Text>
                    </View>
                  </Pressable>

                  {registerPaymentNow && (
                    <View className="bg-slate-100 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 mb-3">
                      <SelectPicker
                        label="Método de pago in situ"
                        value={paymentMethod}
                        options={INSITU_METHOD_OPTIONS}
                        onChange={(val) => setPaymentMethod(val as PaymentMethod)}
                        searchable={false}
                      />

                      <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">Período (opcional, sin símbolos)</Text>
                      <TextInput value={period} onChangeText={(t) => setPeriod(t.replace(/[^A-Za-z0-9\-\/\s]/g, '').slice(0, 30))} placeholder="Ej. 2026-Q4" placeholderTextColor="#64748b" className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm text-slate-900 dark:text-white mb-2.5" />

                      <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">Referencia (solo dígitos si es banco)</Text>
                      <TextInput value={referenceCode} onChangeText={(t) => setReferenceCode(onlyNumbers(t, 20))} keyboardType="number-pad" placeholder="Ej. 12345678" placeholderTextColor="#64748b" className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm text-slate-900 dark:text-white font-mono mb-2.5" />

                      {(paymentMethod === 'pago_movil' || paymentMethod === 'transferencia') && (
                        <SelectPicker
                          label="Banco emisor"
                          value={bankCode}
                          options={BANCO_OPTIONS}
                          onChange={setBankCode}
                          searchPlaceholder="Buscar banco..."
                        />
                      )}
                    </View>
                  )}

                  <View className="pb-4">
                    <ActionButton
                      label={registerPaymentNow ? 'Emitir y cobrar in situ' : 'Emitir obligación'}
                      onPress={handleCreate}
                      loading={saving}
                    />
                  </View>
                </View>
              }
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Gestión Mora / Prórroga */}
      <Modal visible={!!manageObl} transparent animationType="fade" onRequestClose={() => setManageObl(null)}>
        <KeyboardAvoidingView
          behavior={modalKb.behavior}
          enabled={modalKb.enabled}
          style={modalKb.style}
          className="flex-1 bg-black/75 justify-center items-center p-5"
        >
          <View className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl p-5">
            <Text className="text-slate-900 dark:text-white text-base font-bold mb-1">Gestionar obligación</Text>
            <Text className="text-amber-700 dark:text-amber-400 font-mono text-xs mb-3">{manageObl?.planilla_code}</Text>
            <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">Recargo / Mora a sumar (Bs.)</Text>
            <TextInput value={lateFeeInput} onChangeText={(t) => setLateFeeInput(decimalAmount(t))} keyboardType="numeric" className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white font-mono mb-3" />
            <DateMaskedInput label="Nueva fecha de vencimiento" value={newDueDisplay} onChange={setNewDueDisplay} />
            <View className="flex-row gap-2 mt-3">
              <View className="flex-1">
                <ActionButton label="Cancelar" variant="secondary" compact onPress={() => setManageObl(null)} />
              </View>
              <View className="flex-1">
                <ActionButton label="Aplicar" compact onPress={handleApplyLateFee} loading={saving} />
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
}
