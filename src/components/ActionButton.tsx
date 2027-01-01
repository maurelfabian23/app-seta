// src/components/ActionButton.tsx
import React from 'react';
import { Pressable, Text, ActivityIndicator } from 'react-native';
import { SetaIcon, SetaIconName } from './SetaIcon';

interface ActionButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'success' | 'ghost';
  icon?: SetaIconName;
  loading?: boolean;
  disabled?: boolean;
  compact?: boolean;
  fullWidth?: boolean;
  accessibilityLabel?: string;
}

export const ActionButton: React.FC<ActionButtonProps> = ({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  compact = false,
  fullWidth = false,
  accessibilityLabel,
}) => {
  const isDisabled = disabled || loading;

  const variantStyles = {
    primary: {
      container: 'bg-amber-600 border-amber-500/60',
      text: 'text-white',
      iconColor: '#ffffff',
    },
    secondary: {
      container: 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700',
      text: 'text-slate-900 dark:text-slate-100',
      iconColor: '#d97706',
    },
    danger: {
      container: 'bg-red-50 dark:bg-red-700/25 border-red-300 dark:border-red-500/50',
      text: 'text-red-700 dark:text-red-200',
      iconColor: '#dc2626',
    },
    success: {
      container: 'bg-emerald-600 border-emerald-500/60',
      text: 'text-white',
      iconColor: '#ffffff',
    },
    ghost: {
      container: 'bg-transparent border-transparent',
      text: 'text-amber-700 dark:text-amber-400',
      iconColor: '#d97706',
    },
  }[variant];

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      className={`rounded-xl border flex-row items-center justify-center gap-2 shrink-0 ${
        compact ? 'min-h-[40px] px-3.5 py-2' : 'min-h-[48px] px-4 py-3'
      } ${fullWidth ? 'w-full' : ''} ${variantStyles.container} ${isDisabled ? 'opacity-50' : ''}`}
      style={({ pressed }) => ({
        opacity: isDisabled ? 0.5 : pressed ? 0.8 : 1,
      })}
    >
      {loading ? (
        <ActivityIndicator size="small" color={variantStyles.iconColor} />
      ) : (
        <>
          {icon ? (
            <SetaIcon name={icon} size={compact ? 15 : 17} color={variantStyles.iconColor} />
          ) : null}
          <Text
            numberOfLines={1}
            className={`font-semibold ${compact ? 'text-xs' : 'text-sm'} ${variantStyles.text}`}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
};
