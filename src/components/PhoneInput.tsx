// src/components/PhoneInput.tsx
import React from 'react';
import { View, Text, TextInput } from 'react-native';
import { PHONE_AREA_CODES } from '@/src/utils/validationSchemas';
import { onlyNumbers } from '@/src/utils/inputSanitizers';
import { SelectPicker } from './SelectPicker';

interface PhoneInputProps {
  areaCode: string;
  phoneNumber: string;
  onChangeAreaCode: (code: string) => void;
  onChangePhoneNumber: (num: string) => void;
  label?: string;
  optional?: boolean;
}

const AREA_CODE_OPTIONS = PHONE_AREA_CODES.map((code) => ({
  value: code,
  label: code,
}));

export const PhoneInput: React.FC<PhoneInputProps> = ({
  areaCode,
  phoneNumber,
  onChangeAreaCode,
  onChangePhoneNumber,
  label = 'Teléfono de contacto',
  optional = false,
}) => {
  return (
    <View className="mb-4">
      <View className="flex-row items-center justify-between mb-1.5">
        <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold">{label}</Text>
        {optional && (
          <Text className="text-xs text-slate-600 dark:text-slate-400">Opcional</Text>
        )}
      </View>

      <View className="flex-row items-center gap-2">
        <View className="w-28">
          <SelectPicker
            value={areaCode}
            options={AREA_CODE_OPTIONS}
            onChange={onChangeAreaCode}
            searchable={false}
            compact
            accessibilityLabel="Código de área telefónico"
          />
        </View>
        <TextInput
          value={phoneNumber}
          onChangeText={(text) => onChangePhoneNumber(onlyNumbers(text, 7))}
          maxLength={7}
          keyboardType="phone-pad"
          accessibilityLabel={`${label} (7 dígitos)`}
          placeholder="1234567"
          placeholderTextColor="#64748b"
          className="flex-1 min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-base text-slate-900 dark:text-white font-mono"
        />
      </View>
      <Text className="text-xs text-slate-600 dark:text-slate-400 mt-1">
        Código {areaCode} más 7 dígitos numéricos.
      </Text>
    </View>
  );
};
