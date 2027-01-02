// src/components/SetaLogo.tsx
import React from 'react';
import { View, Text } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, G, Path } from 'react-native-svg';

interface SetaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  variant?: 'full' | 'compact' | 'white';
}

// Geometría vectorial oficial del logotipo SETA (sin fondo, viewBox 0 0 375 88)
const LETTER_S =
  'M 115.00 3.00 L 113.09 16.32 L 48.45 16.32 C 44.01 16.32 39.89 19.77 39.28 23.98 L 38.52 29.31 C 37.91 33.52 41.05 36.97 45.49 36.97 L 87.70 36.97 C 99.29 36.97 107.83 43.57 106.67 51.63 L 104.13 69.35 C 102.98 77.41 92.54 84.00 80.95 84.00 L 2.00 84.00 L 3.91 70.68 L 72.48 70.68 C 76.92 70.68 81.04 67.23 81.65 63.02 L 82.46 57.36 C 83.07 53.15 79.93 49.69 75.49 49.69 L 32.95 49.69 C 21.36 49.69 12.82 43.10 13.98 35.04 L 16.47 17.65 C 17.63 9.59 28.05 3.00 39.65 3.00 Z';

const LETTER_E_TOP = 'M 124.00 3.00 L 210.00 3.00 L 208.00 17.00 L 122.00 17.00 Z';

const LETTER_E_BODY =
  'M 121.00 23.00 L 145.00 23.00 L 143.00 37.00 L 174.00 37.00 L 172.00 51.00 L 141.00 51.00 L 138.00 70.00 L 199.00 70.00 L 197.00 84.00 L 112.00 84.00 Z';

const LETTER_T =
  'M 217.00 3.00 L 303.00 3.00 L 301.00 17.00 L 268.00 17.00 L 258.00 84.00 L 235.00 84.00 L 245.00 17.00 L 215.00 17.00 Z';

const LETTER_A =
  'M 318.00 3.00 L 352.00 3.00 L 372.00 84.00 L 349.00 84.00 L 346.00 72.00 L 303.00 72.00 L 297.00 84.00 L 274.00 84.00 Z M 333.00 21.00 L 312.00 58.00 L 344.00 58.00 Z';

export const SetaLogo: React.FC<SetaLogoProps> = ({ size = 'md', variant = 'white' }) => {
  const dimensions =
    size === 'sm'
      ? { width: 150, height: 36, subtitleSize: 9 }
      : size === 'lg'
      ? { width: 256, height: 60, subtitleSize: 13 }
      : { width: 196, height: 46, subtitleSize: 11 };

  const subtitleColorClass =
    variant === 'white'
      ? 'text-slate-100'
      : 'text-[#071738] dark:text-slate-100';

  return (
    <View
      className="items-center"
      accessible
      accessibilityRole="image"
      accessibilityLabel="Logo oficial del Servicio Tributario de Aragua (SETA)"
    >
      <Svg
        width={dimensions.width}
        height={dimensions.height}
        viewBox="0 0 375 88"
        fill="none"
      >
        <Defs>
          <LinearGradient id="setaRedFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#F51D22" />
            <Stop offset="0.45" stopColor="#D60613" />
            <Stop offset="1" stopColor="#8A000B" />
          </LinearGradient>
        </Defs>

        {/* Sombra sutil inferior para volumen institucional sobre fondo claro u oscuro */}
        <G translateX={1.2} translateY={1.8} opacity={0.28}>
          <Path d={LETTER_S} fill="#2B0004" />
          <Path d={LETTER_E_TOP} fill="#2B0004" />
          <Path d={LETTER_E_BODY} fill="#2B0004" />
          <Path d={LETTER_T} fill="#2B0004" fillRule="evenodd" />
          <Path d={LETTER_A} fill="#2B0004" fillRule="evenodd" />
        </G>

        {/* Letras vectoriales SETA */}
        <G>
          <Path d={LETTER_S} fill="url(#setaRedFill)" stroke="#6B0008" strokeWidth={1.3} strokeLinejoin="round" />
          <Path d={LETTER_E_TOP} fill="url(#setaRedFill)" stroke="#6B0008" strokeWidth={1.3} strokeLinejoin="round" />
          <Path d={LETTER_E_BODY} fill="url(#setaRedFill)" stroke="#6B0008" strokeWidth={1.3} strokeLinejoin="round" />
          <Path d={LETTER_T} fill="url(#setaRedFill)" stroke="#6B0008" strokeWidth={1.3} strokeLinejoin="round" />
          <Path
            d={LETTER_A}
            fill="url(#setaRedFill)"
            fillRule="evenodd"
            stroke="#6B0008"
            strokeWidth={1.3}
            strokeLinejoin="round"
          />
        </G>
      </Svg>

      <Text
        className={`italic font-semibold mt-1 ${subtitleColorClass}`}
        style={{ fontSize: dimensions.subtitleSize, letterSpacing: 1.1 }}
      >
        Servicio Tributario de Aragua
      </Text>

      {variant === 'full' && (
        <Text className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 font-semibold">
          Gobierno Bolivariano del Estado Aragua
        </Text>
      )}
    </View>
  );
};

