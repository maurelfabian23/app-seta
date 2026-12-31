// src/components/SetaLogo.tsx
import React from 'react';
import { View, Text, Image } from 'react-native';

const SETA_LOGO_SOURCE = require('../../assets/seta-logo.png');

interface SetaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  variant?: 'full' | 'compact' | 'white';
}

export const SetaLogo: React.FC<SetaLogoProps> = ({ size = 'md', variant = 'white' }) => {
  const dimensions =
    size === 'sm'
      ? { width: 140, height: 56 }
      : size === 'lg'
      ? { width: 250, height: 100 }
      : { width: 190, height: 76 };

  return (
    <View className="items-center">
      <Image
        source={SETA_LOGO_SOURCE}
        alt="Logo oficial del Servicio Tributario de Aragua (SETA)"
        accessibilityLabel="Logo oficial del Servicio Tributario de Aragua (SETA)"
        style={{ width: dimensions.width, height: dimensions.height }}
        resizeMode="contain"
      />

      {variant === 'full' && (
        <Text className="text-xs text-slate-400 mt-2 font-semibold">
          Gobierno Bolivariano del Estado Aragua
        </Text>
      )}
    </View>
  );
};
