// src/components/DateMaskedInput.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { dateMask, formatISOToDDMMYYYY, getTodayISO, parseDDMMYYYYToISO } from '@/src/utils/inputSanitizers';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';
import { SetaIcon } from './SetaIcon';

interface DateMaskedInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  optional?: boolean;
}

export const DateMaskedInput: React.FC<DateMaskedInputProps> = ({
  label,
  value,
  onChange,
  placeholder = 'DD/MM/AAAA',
  optional = false,
}) => {
  const modalKb = useKeyboardAvoidance(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [day, setDay] = useState('15');
  const [month, setMonth] = useState('01');
  const [year, setYear] = useState(String(new Date().getFullYear()));

  const openPicker = () => {
    const iso = parseDDMMYYYYToISO(value);
    if (iso) {
      const [y, m, d] = iso.split('-');
      setYear(y);
      setMonth(m);
      setDay(d);
    } else {
      const today = formatISOToDDMMYYYY(getTodayISO()).split('/');
      setDay(today[0]);
      setMonth(today[1]);
      setYear(today[2]);
    }
    setPickerOpen(true);
  };

  const applyPreset = (offsetDays: number) => {
    onChange(formatISOToDDMMYYYY(getTodayISO(offsetDays)));
    setPickerOpen(false);
  };

  const confirmManual = () => {
    const dd = String(Math.min(31, Math.max(1, parseInt(day, 10) || 1))).padStart(2, '0');
    const mm = String(Math.min(12, Math.max(1, parseInt(month, 10) || 1))).padStart(2, '0');
    const yyyy = String(Math.min(2100, Math.max(2000, parseInt(year, 10) || new Date().getFullYear())));
    onChange(`${dd}/${mm}/${yyyy}`);
    setPickerOpen(false);
  };

  return (
    <View className="mb-3">
      <View className="flex-row items-center justify-between mb-1">
        <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold">{label}</Text>
        {optional && <Text className="text-xs text-slate-600 dark:text-slate-400">Opcional</Text>}
      </View>

      <View className="flex-row items-center gap-2">
        <TextInput
          value={value}
          onChangeText={(text) => onChange(dateMask(text))}
          keyboardType="number-pad"
          maxLength={10}
          accessibilityLabel={label}
          placeholder={placeholder}
          placeholderTextColor="#64748b"
          className="flex-1 min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-base text-slate-900 dark:text-white font-mono"
        />
        <Pressable
          onPress={openPicker}
          accessibilityRole="button"
          accessibilityLabel={`Abrir selector de fecha para ${label}`}
          className="min-w-[46px] min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl items-center justify-center"
          style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}
        >
          <SetaIcon name="calendar" size={18} color="#f59e0b" />
        </Pressable>
      </View>

      <Modal visible={pickerOpen} transparent animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <KeyboardAvoidingView
          behavior={modalKb.behavior}
          enabled={modalKb.enabled}
          style={modalKb.style}
          className="flex-1 bg-black/75 justify-end"
        >
          <View className="bg-white dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 rounded-t-3xl p-5 max-w-md w-full mx-auto">
            <Text className="text-slate-900 dark:text-white text-base font-bold mb-1">Seleccionar fecha</Text>
            <Text className="text-slate-600 dark:text-slate-400 text-xs mb-4">{label}</Text>

            <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">Atajos</Text>
            <View className="flex-row flex-wrap gap-2 mb-4">
              {[
                { label: 'Hoy', days: 0 },
                { label: '+15 días', days: 15 },
                { label: '+30 días', days: 30 },
                { label: '+60 días', days: 60 },
              ].map((p) => (
                <Pressable
                  key={p.label}
                  onPress={() => applyPreset(p.days)}
                  accessibilityRole="button"
                  className="min-h-[40px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-3.5 rounded-xl justify-center"
                  style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}
                >
                  <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold">{p.label}</Text>
                </Pressable>
              ))}
            </View>

            <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-2">Fecha manual</Text>
            <View className="flex-row gap-2 mb-5">
              <View className="flex-1">
                <Text className="text-xs text-slate-600 dark:text-slate-400 mb-1">Día</Text>
                <TextInput
                  value={day}
                  onChangeText={(t) => setDay(t.replace(/[^0-9]/g, '').slice(0, 2))}
                  keyboardType="number-pad"
                  maxLength={2}
                  accessibilityLabel="Día"
                  className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 text-center text-base text-slate-900 dark:text-white font-mono"
                />
              </View>
              <View className="flex-1">
                <Text className="text-xs text-slate-600 dark:text-slate-400 mb-1">Mes</Text>
                <TextInput
                  value={month}
                  onChangeText={(t) => setMonth(t.replace(/[^0-9]/g, '').slice(0, 2))}
                  keyboardType="number-pad"
                  maxLength={2}
                  accessibilityLabel="Mes"
                  className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 text-center text-base text-slate-900 dark:text-white font-mono"
                />
              </View>
              <View className="flex-[1.5]">
                <Text className="text-xs text-slate-600 dark:text-slate-400 mb-1">Año</Text>
                <TextInput
                  value={year}
                  onChangeText={(t) => setYear(t.replace(/[^0-9]/g, '').slice(0, 4))}
                  keyboardType="number-pad"
                  maxLength={4}
                  accessibilityLabel="Año"
                  className="min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 text-center text-base text-slate-900 dark:text-white font-mono"
                />
              </View>
            </View>

            <View className="flex-row gap-2">
              <Pressable
                onPress={() => setPickerOpen(false)}
                accessibilityRole="button"
                className="flex-1 min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl items-center justify-center"
              >
                <Text className="text-slate-800 dark:text-slate-200 font-semibold text-sm">Cancelar</Text>
              </Pressable>
              <Pressable
                onPress={confirmManual}
                accessibilityRole="button"
                className="flex-1 min-h-[46px] bg-amber-600 rounded-xl items-center justify-center"
              >
                <Text className="text-white font-bold text-sm">Aplicar</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};
