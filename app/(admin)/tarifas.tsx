// app/(admin)/tarifas.tsx
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  FlatList,
  ActivityIndicator,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { ScreenHeader } from '@/src/components/ScreenHeader';
import { SelectPicker } from '@/src/components/SelectPicker';
import { ActionButton } from '@/src/components/ActionButton';
import { SetaIcon } from '@/src/components/SetaIcon';
import { useAuthStore } from '@/src/stores/authStore';
import { taxService } from '@/src/services/taxService';
import { TAX_CATEGORY_OPTIONS, formatBs, getCategoryLabel } from '@/src/constants/theme';
import { FormulaVariable, TaxCatalogHistoryEntry, TaxCatalogItem, TaxCategory, TaxSettings } from '@/src/types';
import { showAlert } from '@/src/utils/alert';
import { decimalAmount, safeAlphanumeric, sanitizeUniqueCode, sanitizeVariableKey } from '@/src/utils/inputSanitizers';
import { evaluateFormula, validateFormula } from '@/src/utils/formulaEngine';
import { bcvRateSchema, catalogItemSchema, getFirstZodError } from '@/src/utils/validationSchemas';
import { useRateLimit } from '@/src/hooks/useRateLimit';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';

export default function AdminTarifasScreen() {
  const { profile } = useAuthStore();
  const kb = useKeyboardAvoidance();
  const modalKb = useKeyboardAvoidance(true);
  const { runGuarded } = useRateLimit(1500);
  const [settings, setSettings] = useState<TaxSettings | null>(null);
  const [catalog, setCatalog] = useState<TaxCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [bcvInput, setBcvInput] = useState('');
  const [updatingBcv, setUpdatingBcv] = useState(false);

  // Modal Crear / Editar concepto con Constructor de Fórmulas multi-variable
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TaxCatalogItem | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<TaxCategory>('tfr');
  const [calcType, setCalcType] = useState<'fixed' | 'percentage' | 'formula'>('fixed');
  const [rateValue, setRateValue] = useState('0.1');
  const [unitName, setUnitName] = useState('TCMMV');
  const [description, setDescription] = useState('');
  const [formulaExpr, setFormulaExpr] = useState('deuda * (base * dias) + 0.75');
  const [variables, setVariables] = useState<FormulaVariable[]>([]);
  const [newVarKey, setNewVarKey] = useState('');
  const [newVarLabel, setNewVarLabel] = useState('');
  const [newVarDefault, setNewVarDefault] = useState('1');
  const [savingItem, setSavingItem] = useState(false);

  // Modal Historial de Modificaciones
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyItemName, setHistoryItemName] = useState('');
  const [historyEntries, setHistoryEntries] = useState<TaxCatalogHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [s, cat] = await Promise.all([taxService.getTaxSettings(), taxService.getCatalog(false)]);
      setSettings(s);
      setBcvInput(String(s.bcv_rate));
      setCatalog(cat);
    } catch (err: any) {
      showAlert('Error', err.message || 'No se pudieron cargar las tarifas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleUpdateBcv = async () => {
    await runGuarded(async () => {
      const num = parseFloat(decimalAmount(bcvInput, 4, 6));
      const val = bcvRateSchema.safeParse({ bcv_rate: isNaN(num) ? 0 : num });
      if (!val.success) {
        showAlert('Tasa inválida', getFirstZodError(val.error));
        return;
      }
      setUpdatingBcv(true);
      try {
        const upd = await taxService.updateBcvRate(val.data.bcv_rate, profile?.id);
        setSettings(upd);
        setBcvInput(String(upd.bcv_rate));
        showAlert(
          upd._queuedOffline ? 'Guardado en cola sin conexión' : 'Tasa actualizada',
          upd._queuedOffline
            ? `La nueva tasa BCV (Bs. ${upd.bcv_rate.toFixed(4)}) se aplicó localmente y se sincronizará al reconectarte.`
            : `Nueva tasa oficial BCV/TCMMV: Bs. ${upd.bcv_rate.toFixed(4)}`
        );
      } catch (err: any) {
        showAlert('Error', err.message);
      } finally {
        setUpdatingBcv(false);
      }
    }, 'actualizar la tasa BCV');
  };

  const openCreate = () => {
    setEditingItem(null);
    setCode('');
    setName('');
    setCategory('tfr');
    setCalcType('fixed');
    setRateValue('0.1');
    setUnitName('TCMMV');
    setDescription('');
    setFormulaExpr('deuda * (base * dias) + 0.75');
    setVariables([
      { key: 'deuda', label: 'Deuda (monto no declarado)', default_value: 1000 },
      { key: 'base', label: 'Base (UCD)', default_value: 0.02 },
      { key: 'dias', label: 'Días de retraso', default_value: 5 },
    ]);
    setEditorOpen(true);
  };

  const openEdit = (item: TaxCatalogItem) => {
    setEditingItem(item);
    setCode(item.code);
    setName(item.name);
    setCategory(item.category);
    setCalcType(item.calculation_type);
    setRateValue(String(item.rate_value));
    setUnitName(item.unit_name);
    setDescription(item.description || '');
    setFormulaExpr(item.formula_expression || 'deuda * (base * dias) + 0.75');
    setVariables(Array.isArray(item.formula_variables) ? item.formula_variables : []);
    setEditorOpen(true);
  };

  const addVariable = () => {
    const cleanKey = sanitizeVariableKey(newVarKey);
    if (!cleanKey || !newVarLabel.trim()) {
      showAlert('Variable incompleta', 'Indica una clave (solo minúsculas/números) y una etiqueta.');
      return;
    }
    if (variables.some((v) => v.key === cleanKey)) {
      showAlert('Clave duplicada', `La variable "${cleanKey}" ya existe.`);
      return;
    }
    setVariables((prev) => [
      ...prev,
      { key: cleanKey, label: newVarLabel.trim(), default_value: parseFloat(newVarDefault) || 1 },
    ]);
    setNewVarKey('');
    setNewVarLabel('');
    setNewVarDefault('1');
  };

  const previewFormula = (() => {
    if (calcType !== 'formula') return null;
    const check = validateFormula(formulaExpr, variables.map((v) => v.key));
    if (!check.valid) return { ok: false, msg: check.error };
    try {
      const vals: Record<string, number> = {};
      variables.forEach((v) => { vals[v.key] = Number(v.default_value) || 0; });
      const res = evaluateFormula(formulaExpr, vals);
      return { ok: true, msg: `Resultado prueba con valores por defecto: ${formatBs(res)}` };
    } catch (e: any) {
      return { ok: false, msg: e.message };
    }
  })();

  const handleSave = async () => {
    await runGuarded(async () => {
      const parsedRate = parseFloat(decimalAmount(rateValue, 4, 6)) || 0;
      const baseVal = catalogItemSchema.safeParse({
        code: code.trim(),
        name: name.trim(),
        category,
        calculation_type: calcType,
        rate_value: calcType === 'formula' ? parsedRate || 1 : parsedRate,
        unit_name: unitName.trim(),
        description: description.trim(),
      });
      if (!baseVal.success) {
        showAlert('Validación', getFirstZodError(baseVal.error));
        return;
      }
      if (calcType === 'formula') {
        const fCheck = validateFormula(formulaExpr, variables.map((v) => v.key));
        if (!fCheck.valid) {
          showAlert('Fórmula inválida', fCheck.error || 'Corrige la expresión matemática.');
          return;
        }
      }

      setSavingItem(true);
      try {
        const payload = {
          code: baseVal.data.code,
          name: baseVal.data.name,
          category: baseVal.data.category,
          calculation_type: baseVal.data.calculation_type,
          rate_value: baseVal.data.rate_value,
          unit_name: baseVal.data.unit_name,
          description: baseVal.data.description || null,
          formula_expression: calcType === 'formula' ? formulaExpr.trim() : null,
          formula_variables: calcType === 'formula' ? variables : [],
        };
        if (editingItem) {
          const upd = await taxService.updateCatalogItem(editingItem.id, payload);
          showAlert(
            upd._queuedOffline ? 'Guardado en cola sin conexión' : 'Concepto actualizado',
            upd._queuedOffline
              ? 'El cambio del concepto se aplicó localmente y se sincronizará al reconectarte.'
              : 'El cambio quedó registrado en el historial de auditoría del concepto.'
          );
        } else {
          const created = await taxService.createCatalogItem(payload);
          showAlert(
            created._queuedOffline ? 'Guardado en cola sin conexión' : 'Concepto creado',
            created._queuedOffline
              ? 'El nuevo concepto se guardó localmente y se sincronizará al reconectarte.'
              : 'El nuevo concepto tributario está disponible.'
          );
        }
        setEditorOpen(false);
        loadData();
      } catch (err: any) {
        showAlert('Error', err.message || 'No se pudo guardar el concepto.');
      } finally {
        setSavingItem(false);
      }
    }, 'guardar el concepto');
  };

  const openHistory = async (item: TaxCatalogItem) => {
    setHistoryItemName(item.name);
    setHistoryOpen(true);
    setLoadingHistory(true);
    try {
      const entries = await taxService.getCatalogHistory(item.id);
      setHistoryEntries(entries);
    } catch (err: any) {
      showAlert('Error', err.message || 'No se pudo cargar el historial.');
    } finally {
      setLoadingHistory(false);
    }
  };

  const renderCatalogItem = ({ item }: { item: TaxCatalogItem }) => (
    <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 mb-3">
      <View className="flex-row justify-between items-start mb-1.5">
        <View className="flex-1 mr-3">
          <Text className="text-amber-700 dark:text-amber-400 font-mono text-xs font-semibold">
            {item.code} · {getCategoryLabel(item.category)}
          </Text>
          <Text className="text-slate-900 dark:text-white font-semibold text-sm mt-0.5">{item.name}</Text>
        </View>
        <View className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-2.5 py-1 rounded-lg">
          <Text className="text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold font-mono">
            {item.calculation_type === 'formula'
              ? 'Fórmula'
              : item.calculation_type === 'fixed'
              ? `${item.rate_value} ${item.unit_name}`
              : `${(item.rate_value * 100).toFixed(2)}%`}
          </Text>
        </View>
      </View>

      {item.calculation_type === 'formula' && item.formula_expression && (
        <View className="bg-slate-100 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 my-2">
          <Text className="text-sky-700 dark:text-sky-400 font-mono text-xs">{item.formula_expression}</Text>
        </View>
      )}

      {item.description ? <Text className="text-slate-600 dark:text-slate-400 text-xs mb-2.5">{item.description}</Text> : null}

      <View className="flex-row gap-2 pt-2.5 border-t border-slate-200 dark:border-slate-800">
        <View className="flex-1">
          <ActionButton
            label="Editar"
            icon="edit"
            variant="secondary"
            compact
            onPress={() => openEdit(item)}
            accessibilityLabel={`Editar concepto ${item.name}`}
          />
        </View>
        <View className="flex-1">
          <ActionButton
            label="Historial"
            icon="clock"
            variant="secondary"
            compact
            onPress={() => openHistory(item)}
            accessibilityLabel={`Ver historial de ${item.name}`}
          />
        </View>
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView
      behavior={kb.behavior}
      enabled={kb.enabled}
      style={kb.style}
      className="flex-1 bg-slate-50 dark:bg-[#0B1120]"
    >
      <ScreenHeader
        title="Conceptos y tasa BCV"
        subtitle="Fórmulas multi-variable e historial de cambios"
        fallbackRoute="/(admin)"
        rightSlot={
          <ActionButton
            label="Concepto"
            icon="plus"
            onPress={openCreate}
            compact
            accessibilityLabel="Crear nuevo concepto tributario"
          />
        }
      />

      <FlatList
        data={loading ? [] : catalog}
        keyExtractor={(item) => item.id}
        renderItem={renderCatalogItem}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="p-4 pb-12 max-w-3xl w-full mx-auto"
        ListHeaderComponent={
          <View className="bg-white dark:bg-slate-900 border border-amber-500/40 rounded-xl p-4 mb-5">
            <Text className="text-slate-900 dark:text-white font-bold text-sm">Tasa oficial BCV / TCMMV</Text>
            {settings?.updated_at ? (
              <Text className="text-slate-600 dark:text-slate-400 text-xs mt-0.5">
                Última actualización: {new Date(settings.updated_at).toLocaleDateString('es-VE')}
              </Text>
            ) : null}
            <View className="flex-row gap-2 mt-3">
              <TextInput
                value={bcvInput}
                onChangeText={(t) => setBcvInput(decimalAmount(t, 4, 6))}
                keyboardType="numeric"
                accessibilityLabel="Tasa oficial BCV"
                className="flex-1 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 min-h-[44px] text-amber-700 dark:text-amber-400 font-bold font-mono text-base"
              />
              <ActionButton
                label="Actualizar"
                onPress={handleUpdateBcv}
                loading={updatingBcv}
                compact
              />
            </View>
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator size="large" color="#f59e0b" className="my-8" />
          ) : (
            <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 items-center">
              <Text className="text-slate-600 dark:text-slate-400 text-sm">No hay conceptos tributarios registrados.</Text>
            </View>
          )
        }
      />

      {/* Modal Editor + Constructor de Fórmulas */}
      <Modal visible={editorOpen} transparent animationType="slide" onRequestClose={() => setEditorOpen(false)}>
        <KeyboardAvoidingView
          behavior={modalKb.behavior}
          enabled={modalKb.enabled}
          style={modalKb.style}
          className="flex-1 bg-black/75 justify-end"
        >
          <View className="bg-white dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 rounded-t-3xl p-5 max-h-[92%] max-w-3xl w-full mx-auto">
            <View className="flex-row justify-between items-center mb-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <Text className="text-slate-900 dark:text-white text-base font-bold">
                {editingItem ? 'Editar concepto' : 'Nuevo concepto tributario'}
              </Text>
              <Pressable
                onPress={() => setEditorOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Cerrar editor de concepto"
                className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 items-center justify-center"
              >
                <SetaIcon name="close" size={18} color="#94a3b8" />
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">Código único * (A-Z, 0-9, -, _)</Text>
              <TextInput
                value={code}
                onChangeText={(t) => setCode(sanitizeUniqueCode(t))}
                placeholder="Ej. DF-MORA-01"
                placeholderTextColor="#64748b"
                className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-amber-700 dark:text-amber-400 font-mono mb-3"
              />

              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">Nombre *</Text>
              <TextInput
                value={name}
                onChangeText={(t) => setName(safeAlphanumeric(t, 120))}
                className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white mb-3"
              />

              <SelectPicker
                label="Categoría *"
                value={category}
                options={TAX_CATEGORY_OPTIONS}
                onChange={(val) => setCategory(val as TaxCategory)}
                searchable={false}
              />

              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">Tipo de cálculo</Text>
              <View className="flex-row gap-2 mb-3">
                <Pressable
                  onPress={() => setCalcType('fixed')}
                  accessibilityRole="button"
                  accessibilityState={{ selected: calcType === 'fixed' }}
                  className={`flex-1 min-h-[40px] rounded-xl border items-center justify-center ${calcType === 'fixed' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'}`}
                >
                  <Text className={`text-xs font-semibold ${calcType === 'fixed' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Fijo</Text>
                </Pressable>
                <Pressable
                  onPress={() => setCalcType('percentage')}
                  accessibilityRole="button"
                  accessibilityState={{ selected: calcType === 'percentage' }}
                  className={`flex-1 min-h-[40px] rounded-xl border items-center justify-center ${calcType === 'percentage' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'}`}
                >
                  <Text className={`text-xs font-semibold ${calcType === 'percentage' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Porcentual</Text>
                </Pressable>
                <Pressable
                  onPress={() => setCalcType('formula')}
                  accessibilityRole="button"
                  accessibilityState={{ selected: calcType === 'formula' }}
                  className={`flex-1 min-h-[40px] rounded-xl border items-center justify-center ${calcType === 'formula' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'}`}
                >
                  <Text className={`text-xs font-semibold ${calcType === 'formula' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Fórmula</Text>
                </Pressable>
              </View>

              {calcType !== 'formula' ? (
                <View className="flex-row gap-2 mb-3">
                  <View className="flex-1">
                    <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">
                      {calcType === 'fixed' ? 'Tarifa (TCMMV)' : 'Factor (ej. 0.001)'}
                    </Text>
                    <TextInput value={rateValue} onChangeText={(t) => setRateValue(decimalAmount(t, 4, 6))} keyboardType="numeric" className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-3 text-sm text-slate-900 dark:text-white font-mono" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">Unidad</Text>
                    <TextInput value={unitName} onChangeText={(t) => setUnitName(safeAlphanumeric(t, 20))} className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-3 text-sm text-slate-900 dark:text-white" />
                  </View>
                </View>
              ) : (
                <View className="bg-slate-100 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 mb-3">
                  <Text className="text-amber-700 dark:text-amber-400 text-xs font-bold mb-1">Constructor de variables y fórmula</Text>
                  <Text className="text-slate-600 dark:text-slate-400 text-xs mb-2.5">
                    Ejemplo: deuda * [base * dias] + 0.75 (admite paréntesis y corchetes)
                  </Text>

                  <FlatList
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    data={variables}
                    keyExtractor={(v) => v.key}
                    className="mb-2.5"
                    contentContainerClassName="gap-2"
                    renderItem={({ item: v }) => (
                      <Pressable
                        onPress={() => setVariables((prev) => prev.filter((x) => x.key !== v.key))}
                        accessibilityRole="button"
                        accessibilityLabel={`Eliminar variable ${v.key}`}
                        className="bg-sky-500/20 border border-sky-500/40 px-3 py-1.5 rounded-full flex-row items-center gap-1.5"
                      >
                        <Text className="text-sky-700 dark:text-sky-300 text-xs font-mono">
                          {v.key}={v.default_value}
                        </Text>
                        <SetaIcon name="close" size={12} color="#7dd3fc" />
                      </Pressable>
                    )}
                  />

                  <View className="flex-row gap-1.5 mb-2.5">
                    <TextInput value={newVarKey} onChangeText={(t) => setNewVarKey(sanitizeVariableKey(t))} placeholder="clave" placeholderTextColor="#64748b" className="w-20 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 min-h-[40px] text-xs text-slate-900 dark:text-white font-mono" />
                    <TextInput value={newVarLabel} onChangeText={setNewVarLabel} placeholder="Etiqueta" placeholderTextColor="#64748b" className="flex-1 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 min-h-[40px] text-xs text-slate-900 dark:text-white" />
                    <TextInput value={newVarDefault} onChangeText={(t) => setNewVarDefault(decimalAmount(t, 4))} placeholder="Val" placeholderTextColor="#64748b" keyboardType="numeric" className="w-16 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 min-h-[40px] text-xs text-slate-900 dark:text-white font-mono" />
                    <Pressable
                      onPress={addVariable}
                      accessibilityRole="button"
                      accessibilityLabel="Agregar variable"
                      className="bg-sky-600 px-3 min-h-[40px] rounded-lg items-center justify-center"
                    >
                      <SetaIcon name="plus" size={16} color="#ffffff" />
                    </Pressable>
                  </View>

                  <TextInput
                    value={formulaExpr}
                    onChangeText={setFormulaExpr}
                    placeholder="deuda * (base * dias) + 0.75"
                    placeholderTextColor="#64748b"
                    className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-3 text-xs text-sky-700 dark:text-sky-300 font-mono mb-2"
                  />
                  {previewFormula && (
                    <View className="flex-row items-center gap-1.5">
                      <SetaIcon
                        name={previewFormula.ok ? 'check' : 'alert'}
                        size={14}
                        color={previewFormula.ok ? '#34d399' : '#f87171'}
                      />
                      <Text className={`text-xs font-semibold flex-1 ${previewFormula.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                        {previewFormula.msg}
                      </Text>
                    </View>
                  )}
                </View>
              )}

              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">Descripción / Base legal</Text>
              <TextInput
                value={description}
                onChangeText={(t) => setDescription(safeAlphanumeric(t, 250))}
                multiline
                className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white mb-4 min-h-[72px]"
              />

              <View className="pb-4">
                <ActionButton
                  label="Guardar concepto"
                  onPress={handleSave}
                  loading={savingItem}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Historial de Modificaciones */}
      <Modal visible={historyOpen} transparent animationType="slide" onRequestClose={() => setHistoryOpen(false)}>
        <View className="flex-1 bg-black/75 justify-end">
          <View className="bg-white dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 rounded-t-3xl p-5 max-h-[82%] max-w-3xl w-full mx-auto">
            <View className="flex-row justify-between items-center mb-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <View className="flex-1 mr-3">
                <Text className="text-slate-900 dark:text-white text-base font-bold">Historial de modificaciones</Text>
                <Text className="text-amber-700 dark:text-amber-400 text-xs mt-0.5" numberOfLines={1}>{historyItemName}</Text>
              </View>
              <Pressable
                onPress={() => setHistoryOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Cerrar historial"
                className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 items-center justify-center"
              >
                <SetaIcon name="close" size={18} color="#94a3b8" />
              </Pressable>
            </View>

            <FlatList
              data={loadingHistory ? [] : historyEntries}
              keyExtractor={(h) => h.id}
              contentContainerClassName="pb-4"
              ListEmptyComponent={
                loadingHistory ? (
                  <ActivityIndicator color="#f59e0b" className="my-6" />
                ) : (
                  <Text className="text-slate-600 dark:text-slate-400 text-xs text-center py-6">
                    Este concepto aún no tiene modificaciones registradas.
                  </Text>
                )
              }
              renderItem={({ item: h }) => (
                <View className="bg-slate-100 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 rounded-xl p-3 mb-2.5">
                  <Text className="text-amber-700 dark:text-amber-400 text-[11px] font-mono font-semibold">
                    {h.changed_by_name} ({h.changed_by_doc}) · {new Date(h.changed_at).toLocaleString('es-VE')}
                  </Text>
                  <Text className="text-slate-700 dark:text-slate-300 text-xs mt-1">
                    Tarifa: {h.old_values?.rate_value} → <Text className="text-slate-900 dark:text-white font-semibold">{h.new_values?.rate_value}</Text>
                  </Text>
                  {h.new_values?.formula_expression !== h.old_values?.formula_expression && (
                    <Text className="text-sky-700 dark:text-sky-400 text-xs font-mono mt-1">
                      Fórmula: {h.old_values?.formula_expression || '-'} → {h.new_values?.formula_expression || '-'}
                    </Text>
                  )}
                </View>
              )}
            />
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}
