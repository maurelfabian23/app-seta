// app/(admin)/reportes.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { ScreenHeader } from '@/src/components/ScreenHeader';
import { DateMaskedInput } from '@/src/components/DateMaskedInput';
import { SelectPicker } from '@/src/components/SelectPicker';
import { ActionButton } from '@/src/components/ActionButton';
import { adminService } from '@/src/services/adminService';
import { exportService } from '@/src/utils/exportService';
import { MUNICIPIOS_ARAGUA, TAX_CATEGORIES, formatBs } from '@/src/constants/theme';
import { parseDDMMYYYYToISO } from '@/src/utils/inputSanitizers';
import { showAlert } from '@/src/utils/alert';
import { useRateLimit } from '@/src/hooks/useRateLimit';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';
import { ReportResult } from '@/src/types';

const REPORT_COLUMNS: Record<'obligaciones' | 'pagos' | 'contribuyentes', Array<{ key: string; label: string }>> = {
  obligaciones: [
    { key: 'planilla', label: 'Planilla' },
    { key: 'emision', label: 'Emisión' },
    { key: 'vencimiento', label: 'Vence' },
    { key: 'contribuyente', label: 'Contribuyente' },
    { key: 'documento', label: 'C.I./RIF' },
    { key: 'municipio', label: 'Municipio' },
    { key: 'categoria', label: 'Categoría' },
    { key: 'monto_bs', label: 'Monto (Bs.)' },
    { key: 'pagado_bs', label: 'Pagado (Bs.)' },
    { key: 'pendiente_bs', label: 'Pendiente (Bs.)' },
    { key: 'estatus', label: 'Estatus' },
  ],
  pagos: [
    { key: 'fecha', label: 'Fecha' },
    { key: 'contribuyente', label: 'Contribuyente' },
    { key: 'documento', label: 'C.I./RIF' },
    { key: 'planilla', label: 'Planilla' },
    { key: 'metodo', label: 'Método' },
    { key: 'referencia', label: 'Referencia' },
    { key: 'comprobante', label: 'Serial' },
    { key: 'monto_bs', label: 'Monto (Bs.)' },
    { key: 'credito_generado', label: 'Crédito Gen.' },
    { key: 'estatus', label: 'Estatus' },
  ],
  contribuyentes: [
    { key: 'contribuyente', label: 'Contribuyente' },
    { key: 'documento', label: 'C.I./RIF' },
    { key: 'tipo_persona', label: 'Tipo' },
    { key: 'municipio', label: 'Municipio' },
    { key: 'telefono', label: 'Teléfono' },
    { key: 'estatus', label: 'Estatus' },
    { key: 'obligaciones_abiertas', label: 'Oblig. Abiertas' },
    { key: 'saldo_favor_bs', label: 'Saldo Favor' },
    { key: 'deuda_total_bs', label: 'Deuda Total' },
  ],
};

const REPORT_STATUS_OPTIONS: Record<
  'obligaciones' | 'pagos' | 'contribuyentes',
  Array<{ value: string; label: string }>
> = {
  obligaciones: [
    { value: 'all', label: 'Todos los estatus' },
    { value: 'pending', label: 'Pendiente' },
    { value: 'partial', label: 'Parcial' },
    { value: 'expired', label: 'Vencida' },
    { value: 'paid', label: 'Pagada' },
    { value: 'rejected', label: 'Anulada' },
  ],
  pagos: [
    { value: 'all', label: 'Todos los estatus' },
    { value: 'pending', label: 'En revisión' },
    { value: 'approved', label: 'Aprobado' },
    { value: 'rejected', label: 'Rechazado' },
  ],
  contribuyentes: [
    { value: 'all', label: 'Todos los estatus' },
    { value: 'solvente', label: 'Solvente / Activo' },
    { value: 'deudor', label: 'Deudor' },
    { value: 'sancionado', label: 'Sancionado' },
    { value: 'inactivo', label: 'Inactivo' },
    { value: 'en_revision', label: 'En revisión' },
  ],
};

export default function AdminReportesScreen() {
  const kb = useKeyboardAvoidance();
  const { runGuarded } = useRateLimit(1500);
  const [reportType, setReportType] = useState<'obligaciones' | 'pagos' | 'contribuyentes'>('obligaciones');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [municipio, setMunicipio] = useState('all');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ReportResult | null>(null);

  const handleGenerate = async () => {
    await runGuarded(async () => {
      setLoading(true);
      try {
        const data = await adminService.getReportData({
          reportType,
          dateFrom: dateFrom ? parseDDMMYYYYToISO(dateFrom) : null,
          dateTo: dateTo ? parseDDMMYYYYToISO(dateTo) : null,
          municipio,
          category,
          status,
          search,
        });
        setResult(data);
      } catch (err: any) {
        showAlert('Error', err.message || 'No se pudo consultar el reporte.');
      } finally {
        setLoading(false);
      }
    }, 'consultar el reporte');
  };

  const filtersSummary = `Tipo: ${reportType}, Municipio: ${municipio === 'all' ? 'Todos' : municipio}, Categoría: ${category === 'all' ? 'Todas' : category}, Estatus: ${status === 'all' ? 'Todos' : status}`;
  const cols = REPORT_COLUMNS[reportType];
  const previewRows = result ? result.rows.slice(0, 20) : [];

  return (
    <KeyboardAvoidingView
      behavior={kb.behavior}
      enabled={kb.enabled}
      style={kb.style}
      className="flex-1 bg-slate-50 dark:bg-[#0B1120]"
    >
      <ScreenHeader
        title="Reportes y exportación"
        subtitle="Filtros avanzados con descarga PDF y Excel (.xlsx)"
        fallbackRoute="/(admin)"
      />

      <FlatList
        data={previewRows}
        keyExtractor={(row, idx) => `${row.documento || 'row'}-${row.planilla || idx}-${idx}`}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="p-4 pb-12 max-w-3xl w-full mx-auto"
        ListHeaderComponent={
          <View>
            <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 mb-4">
              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">Tipo de reporte</Text>
              <View className="flex-row gap-2 mb-3">
                <Pressable
                  onPress={() => { setReportType('obligaciones'); setStatus('all'); setResult(null); }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: reportType === 'obligaciones' }}
                  className={`flex-1 min-h-[42px] rounded-xl border items-center justify-center ${reportType === 'obligaciones' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'}`}
                >
                  <Text className={`text-xs font-semibold ${reportType === 'obligaciones' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Obligaciones</Text>
                </Pressable>
                <Pressable
                  onPress={() => { setReportType('pagos'); setStatus('all'); setResult(null); }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: reportType === 'pagos' }}
                  className={`flex-1 min-h-[42px] rounded-xl border items-center justify-center ${reportType === 'pagos' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'}`}
                >
                  <Text className={`text-xs font-semibold ${reportType === 'pagos' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Pagos</Text>
                </Pressable>
                <Pressable
                  onPress={() => { setReportType('contribuyentes'); setStatus('all'); setResult(null); }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: reportType === 'contribuyentes' }}
                  className={`flex-1 min-h-[42px] rounded-xl border items-center justify-center ${reportType === 'contribuyentes' ? 'bg-amber-600 border-amber-500' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'}`}
                >
                  <Text className={`text-xs font-semibold ${reportType === 'contribuyentes' ? 'text-white' : 'text-slate-700 dark:text-slate-200'}`}>Contribuyentes</Text>
                </Pressable>
              </View>

              {reportType !== 'contribuyentes' && (
                <View className="flex-row gap-2 mb-2">
                  <View className="flex-1">
                    <DateMaskedInput label="Desde" value={dateFrom} onChange={setDateFrom} optional />
                  </View>
                  <View className="flex-1">
                    <DateMaskedInput label="Hasta" value={dateTo} onChange={setDateTo} optional />
                  </View>
                </View>
              )}

              <SelectPicker
                label="Municipio"
                value={municipio}
                options={[
                  { value: 'all', label: 'Todos los municipios' },
                  ...MUNICIPIOS_ARAGUA.map((m) => ({ value: m, label: m })),
                ]}
                onChange={setMunicipio}
                searchPlaceholder="Buscar municipio de Aragua..."
              />

              {reportType !== 'contribuyentes' && (
                <SelectPicker
                  label="Categoría"
                  value={category}
                  options={[
                    { value: 'all', label: 'Todas las categorías' },
                    ...TAX_CATEGORIES.map((c) => ({ value: c.key, label: c.label })),
                  ]}
                  onChange={setCategory}
                  searchable={false}
                />
              )}

              <SelectPicker
                label="Estatus"
                value={status}
                options={REPORT_STATUS_OPTIONS[reportType]}
                onChange={setStatus}
                searchable={false}
              />

              <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">Buscar contribuyente (opcional)</Text>
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Nombre o número de documento..."
                placeholderTextColor="#64748b"
                className="bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white mb-4"
              />

              <ActionButton
                label="Consultar reporte"
                icon="search"
                onPress={handleGenerate}
                loading={loading}
              />
            </View>

            {result && (
              <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 mb-3">
                <View className="flex-row justify-between items-center flex-wrap gap-3">
                  <View>
                    <Text className="text-slate-900 dark:text-white font-bold text-sm">{result.count} registro(s)</Text>
                    <Text className="text-amber-700 dark:text-amber-400 font-mono text-xs font-semibold mt-0.5">
                      Total: {formatBs(result.total_amount)}
                    </Text>
                  </View>
                  <View className="flex-row gap-2">
                    <ActionButton
                      label="PDF"
                      icon="document"
                      variant="danger"
                      compact
                      onPress={() => exportService.exportReportPdf(`Reporte de ${reportType}`, filtersSummary, cols, result.rows, result.total_amount)}
                    />
                    <ActionButton
                      label="Excel"
                      icon="download"
                      variant="success"
                      compact
                      onPress={() => exportService.exportReportXlsx(`seta_${reportType}_${Date.now()}.xlsx`, reportType, cols, result.rows)}
                    />
                  </View>
                </View>
              </View>
            )}
          </View>
        }
        renderItem={({ item: row }) => (
          <View className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 mb-2">
            <Text className="text-slate-900 dark:text-white font-semibold text-xs">{row.contribuyente}</Text>
            <Text className="text-amber-700 dark:text-amber-400 font-mono text-[11px] mt-0.5">
              {row.documento} {row.planilla ? `· ${row.planilla}` : ''} {row.estatus ? `· ${String(row.estatus)}` : ''}
            </Text>
            <Text className="text-emerald-700 dark:text-emerald-400 font-mono text-xs font-bold mt-1">
              {formatBs(row.monto_bs ?? row.deuda_total_bs ?? 0)}
            </Text>
          </View>
        )}
        ListFooterComponent={
          result && result.rows.length > 20 ? (
            <Text className="text-slate-600 dark:text-slate-400 text-xs text-center mt-2">
              Vista previa de 20 registros. Exporta en PDF o Excel para ver los {result.rows.length} completos.
            </Text>
          ) : undefined
        }
      />
    </KeyboardAvoidingView>
  );
}
