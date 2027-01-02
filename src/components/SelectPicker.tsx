// src/components/SelectPicker.tsx
import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  Modal,
  FlatList,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useKeyboardAvoidance } from '@/src/hooks/useKeyboardAvoidance';
import { SetaIcon } from './SetaIcon';

export interface SelectOption {
  value: string;
  label: string;
  subtitle?: string;
}

interface SelectPickerProps {
  label?: string;
  placeholder?: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  searchable?: boolean;
  searchPlaceholder?: string;
  disabled?: boolean;
  optional?: boolean;
  compact?: boolean;
  accessibilityLabel?: string;
}

export const SelectPicker: React.FC<SelectPickerProps> = ({
  label,
  placeholder = 'Seleccionar una opción...',
  value,
  options,
  onChange,
  searchable,
  searchPlaceholder = 'Buscar...',
  disabled = false,
  optional = false,
  compact = false,
  accessibilityLabel,
}) => {
  const modalKb = useKeyboardAvoidance(true);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const showSearch = searchable ?? options.length > 6;
  const selectedOption = useMemo(
    () => options.find((o) => o.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.subtitle && o.subtitle.toLowerCase().includes(q)) ||
        o.value.toLowerCase().includes(q)
    );
  }, [options, query]);

  const handleOpen = () => {
    if (disabled) return;
    setQuery('');
    setOpen(true);
  };

  const handleSelect = (val: string) => {
    onChange(val);
    setOpen(false);
    setQuery('');
  };

  return (
    <View className={compact ? '' : 'mb-4'}>
      {label ? (
        <View className="flex-row items-center justify-between mb-1.5">
          <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold">{label}</Text>
          {optional ? (
            <Text className="text-xs text-slate-600 dark:text-slate-400">Opcional</Text>
          ) : null}
        </View>
      ) : null}

      <Pressable
        onPress={handleOpen}
        disabled={disabled}
        accessibilityRole="combobox"
        accessibilityLabel={accessibilityLabel || label || placeholder}
        accessibilityState={{ expanded: open, disabled }}
        className={`bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl flex-row items-center justify-between gap-2 ${
          compact ? 'min-h-[46px] px-3' : 'min-h-[46px] px-4 py-2.5'
        } ${disabled ? 'opacity-50' : ''}`}
        style={({ pressed }) => ({ opacity: disabled ? 0.5 : pressed ? 0.85 : 1 })}
      >
        <View className="flex-1 min-w-0">
          <Text
            numberOfLines={1}
            className={`${compact ? 'text-sm font-mono font-bold text-amber-700 dark:text-amber-400' : 'text-sm'} ${
              selectedOption ? (compact ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-white font-semibold') : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </Text>
          {!compact && selectedOption?.subtitle ? (
            <Text numberOfLines={1} className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 font-mono">
              {selectedOption.subtitle}
            </Text>
          ) : null}
        </View>
        <SetaIcon name="chevron-down" size={16} color="#94a3b8" />
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView
          behavior={modalKb.behavior}
          enabled={modalKb.enabled}
          style={modalKb.style}
          className="flex-1 bg-black/75 justify-end"
        >
          <View className="bg-white dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 rounded-t-3xl p-5 max-h-[80%] max-w-3xl w-full mx-auto">
            <View className="flex-row items-center justify-between pb-3 mb-3 border-b border-slate-200 dark:border-slate-800">
              <Text className="text-slate-900 dark:text-white text-base font-bold flex-1 mr-3" numberOfLines={1}>
                {label || 'Seleccionar opción'}
              </Text>
              <Pressable
                onPress={() => setOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Cerrar selector"
                className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 items-center justify-center shrink-0"
              >
                <SetaIcon name="close" size={18} color="#94a3b8" />
              </Pressable>
            </View>

            {showSearch ? (
              <View className="flex-row items-center bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 mb-3">
                <SetaIcon name="search" size={16} color="#64748b" />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder={searchPlaceholder}
                  placeholderTextColor="#64748b"
                  accessibilityLabel={searchPlaceholder}
                  className="flex-1 min-h-[44px] px-2.5 text-sm text-slate-900 dark:text-white"
                />
              </View>
            ) : null}

            <FlatList
              data={filteredOptions}
              keyExtractor={(item) => item.value}
              keyboardShouldPersistTaps="handled"
              contentContainerClassName="pb-4"
              ListEmptyComponent={
                <Text className="text-slate-600 dark:text-slate-400 text-xs text-center py-6">
                  No se encontraron opciones para esa búsqueda.
                </Text>
              }
              renderItem={({ item }) => {
                const isSelected = item.value === value;
                return (
                  <Pressable
                    onPress={() => handleSelect(item.value)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }}
                    className={`min-h-[48px] px-4 py-3 rounded-xl mb-1.5 flex-row items-center justify-between gap-3 border ${
                      isSelected
                        ? 'bg-amber-600/15 border-amber-500/60'
                        : 'bg-slate-100 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <View className="flex-1 min-w-0">
                      <Text
                        className={`text-sm font-semibold ${
                          isSelected ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {item.label}
                      </Text>
                      {item.subtitle ? (
                        <Text className="text-xs text-slate-600 dark:text-slate-400 font-mono mt-0.5">
                          {item.subtitle}
                        </Text>
                      ) : null}
                    </View>
                    {isSelected ? <SetaIcon name="check" size={17} color="#f59e0b" /> : null}
                  </Pressable>
                );
              }}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};
