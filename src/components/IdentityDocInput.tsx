// src/components/IdentityDocInput.tsx
import React from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import { DocType, PersonType } from '@/src/types';
import { JURIDICO_DOC_TYPES, NATURAL_DOC_TYPES } from '@/src/utils/validationSchemas';
import { onlyNumbers } from '@/src/utils/inputSanitizers';
import { SetaIcon } from './SetaIcon';

interface IdentityDocInputProps {
  docType: DocType;
  docNumber: string;
  onChangeDocType: (type: DocType) => void;
  onChangeDocNumber: (num: string) => void;
  label?: string;
  restrictPersonType?: PersonType;
  disabled?: boolean;
}

export const IdentityDocInput: React.FC<IdentityDocInputProps> = ({
  docType,
  docNumber,
  onChangeDocType,
  onChangeDocNumber,
  label,
  restrictPersonType,
  disabled = false,
}) => {
  const isJuridico = (JURIDICO_DOC_TYPES as readonly string[]).includes(docType);
  const currentPersonType: PersonType = restrictPersonType || (isJuridico ? 'juridico' : 'natural');
  const availableTypes: readonly DocType[] =
    currentPersonType === 'juridico' ? JURIDICO_DOC_TYPES : NATURAL_DOC_TYPES;

  const switchPersonType = (next: PersonType) => {
    if (disabled || restrictPersonType) return;
    onChangeDocType(next === 'juridico' ? 'J' : 'V');
  };

  const resolvedLabel =
    label ||
    (currentPersonType === 'juridico'
      ? 'RIF o registro jurídico (J, G, C)'
      : 'Cédula o pasaporte (V, E, P)');

  return (
    <View className="mb-4">
      <Text className="text-slate-700 dark:text-slate-300 text-xs font-semibold mb-1.5">
        {resolvedLabel}
      </Text>

      {!restrictPersonType && (
        <View className="flex-row gap-2 mb-2">
          <Pressable
            disabled={disabled}
            onPress={() => switchPersonType('natural')}
            accessibilityRole="radio"
            accessibilityState={{ selected: currentPersonType === 'natural' }}
            className={`flex-1 min-h-[44px] rounded-xl border flex-row items-center justify-center gap-1.5 ${
              currentPersonType === 'natural'
                ? 'bg-amber-600/20 border-amber-500'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
            }`}
            style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
          >
            <SetaIcon
              name="user"
              size={15}
              color={currentPersonType === 'natural' ? '#f59e0b' : '#94a3b8'}
            />
            <Text
              className={`text-xs font-semibold ${
                currentPersonType === 'natural' ? 'text-amber-700 dark:text-amber-300' : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              Persona natural
            </Text>
          </Pressable>

          <Pressable
            disabled={disabled}
            onPress={() => switchPersonType('juridico')}
            accessibilityRole="radio"
            accessibilityState={{ selected: currentPersonType === 'juridico' }}
            className={`flex-1 min-h-[44px] rounded-xl border flex-row items-center justify-center gap-1.5 ${
              currentPersonType === 'juridico'
                ? 'bg-amber-600/20 border-amber-500'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
            }`}
            style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
          >
            <SetaIcon
              name="building"
              size={15}
              color={currentPersonType === 'juridico' ? '#f59e0b' : '#94a3b8'}
            />
            <Text
              className={`text-xs font-semibold ${
                currentPersonType === 'juridico' ? 'text-amber-700 dark:text-amber-300' : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              Persona jurídica
            </Text>
          </Pressable>
        </View>
      )}

      <View className="flex-row gap-2 items-center">
        <View className="flex-row bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-300 dark:border-slate-700">
          {availableTypes.map((type) => (
            <Pressable
              key={type}
              disabled={disabled}
              onPress={() => onChangeDocType(type)}
              accessibilityRole="button"
              accessibilityLabel={`Tipo de documento ${type}`}
              accessibilityState={{ selected: docType === type }}
              className={`min-w-[38px] min-h-[38px] px-2.5 rounded-lg items-center justify-center ${
                docType === type ? 'bg-amber-600' : 'bg-transparent'
              }`}
              style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
            >
              <Text className={`text-xs font-bold ${docType === type ? 'text-white' : 'text-slate-700 dark:text-slate-300'}`}>
                {type}
              </Text>
            </Pressable>
          ))}
        </View>

        <TextInput
          editable={!disabled}
          value={docNumber}
          onChangeText={(text) => onChangeDocNumber(onlyNumbers(text, 10))}
          maxLength={10}
          keyboardType="number-pad"
          accessibilityLabel={resolvedLabel}
          placeholder={currentPersonType === 'juridico' ? '30123456' : '12345678'}
          placeholderTextColor="#64748b"
          className="flex-1 min-h-[46px] bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-base text-slate-900 dark:text-white font-mono"
        />
      </View>
    </View>
  );
};
