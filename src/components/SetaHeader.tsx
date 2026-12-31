// src/components/SetaHeader.tsx
import React from 'react';
import { View, Text } from 'react-native';
import { SetaLogo } from './SetaLogo';

interface SetaHeaderProps {
  subtitle?: string;
}

export const SetaHeader: React.FC<SetaHeaderProps> = ({ subtitle }) => {
  return (
    <View className="items-center mb-4">
      <SetaLogo size="md" variant="full" />
      {subtitle && (
        <Text className="text-xs text-slate-500 font-medium text-center mt-2">
          {subtitle}
        </Text>
      )}
      <View className="h-[1px] bg-slate-200 w-full mt-3" />
    </View>
  );
};
