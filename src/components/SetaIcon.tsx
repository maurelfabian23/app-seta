// src/components/SetaIcon.tsx
// Conjunto único de iconos vectoriales institucionales (trazo uniforme 1.85, sin emojis)
import React from 'react';
import Svg, { Path, Circle, Rect, Line, Polyline } from 'react-native-svg';

export type SetaIconName =
  | 'arrow-left'
  | 'bell'
  | 'credit-card'
  | 'document'
  | 'users'
  | 'scale'
  | 'shield'
  | 'search'
  | 'chart'
  | 'settings'
  | 'camera'
  | 'tag'
  | 'scroll'
  | 'layers'
  | 'building'
  | 'qr'
  | 'download'
  | 'calendar'
  | 'alert'
  | 'wifi-off'
  | 'sync'
  | 'upload'
  | 'edit'
  | 'clock'
  | 'check'
  | 'close'
  | 'plus'
  | 'chevron-right'
  | 'chevron-down'
  | 'receipt'
  | 'bank'
  | 'wallet'
  | 'logout'
  | 'user'
  | 'sun'
  | 'moon'
  | 'monitor';

interface SetaIconProps {
  name: SetaIconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export const SetaIcon: React.FC<SetaIconProps> = ({
  name,
  size = 18,
  color = '#cbd5e1',
  strokeWidth = 1.85,
}) => {
  const common = {
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      {name === 'arrow-left' && (
        <>
          <Line x1="19" y1="12" x2="5" y2="12" {...common} />
          <Polyline points="12 19 5 12 12 5" {...common} />
        </>
      )}
      {name === 'bell' && (
        <>
          <Path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" {...common} />
          <Path d="M13.73 21a2 2 0 0 1-3.46 0" {...common} />
        </>
      )}
      {name === 'credit-card' && (
        <>
          <Rect x="2" y="5" width="20" height="14" rx="2" {...common} />
          <Line x1="2" y1="10" x2="22" y2="10" {...common} />
        </>
      )}
      {name === 'document' && (
        <>
          <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" {...common} />
          <Polyline points="14 2 14 8 20 8" {...common} />
          <Line x1="8" y1="13" x2="16" y2="13" {...common} />
          <Line x1="8" y1="17" x2="13" y2="17" {...common} />
        </>
      )}
      {name === 'users' && (
        <>
          <Path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" {...common} />
          <Circle cx="9" cy="7" r="4" {...common} />
          <Path d="M23 21v-2a4 4 0 0 0-3-3.87" {...common} />
          <Path d="M16 3.13a4 4 0 0 1 0 7.75" {...common} />
        </>
      )}
      {name === 'user' && (
        <>
          <Path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" {...common} />
          <Circle cx="12" cy="7" r="4" {...common} />
        </>
      )}
      {name === 'scale' && (
        <>
          <Line x1="12" y1="3" x2="12" y2="21" {...common} />
          <Line x1="5" y1="21" x2="19" y2="21" {...common} />
          <Path d="M4 7h16" {...common} />
          <Path d="M6 7l-3 7h6l-3-7z" {...common} />
          <Path d="M18 7l-3 7h6l-3-7z" {...common} />
        </>
      )}
      {name === 'shield' && (
        <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" {...common} />
      )}
      {name === 'search' && (
        <>
          <Circle cx="11" cy="11" r="7" {...common} />
          <Line x1="21" y1="21" x2="16.65" y2="16.65" {...common} />
        </>
      )}
      {name === 'chart' && (
        <>
          <Line x1="18" y1="20" x2="18" y2="10" {...common} />
          <Line x1="12" y1="20" x2="12" y2="4" {...common} />
          <Line x1="6" y1="20" x2="6" y2="14" {...common} />
          <Line x1="3" y1="20" x2="21" y2="20" {...common} />
        </>
      )}
      {name === 'settings' && (
        <>
          <Circle cx="12" cy="12" r="3" {...common} />
          <Path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" {...common} />
        </>
      )}
      {name === 'camera' && (
        <>
          <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" {...common} />
          <Circle cx="12" cy="13" r="4" {...common} />
        </>
      )}
      {name === 'tag' && (
        <>
          <Path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" {...common} />
          <Circle cx="7" cy="7" r="1.2" {...common} />
        </>
      )}
      {name === 'scroll' && (
        <>
          <Path d="M8 21h12a2 2 0 0 0 2-2v-2H10v2a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v3h4" {...common} />
          <Path d="M19 17V5a2 2 0 0 0-2-2H4" {...common} />
        </>
      )}
      {name === 'layers' && (
        <>
          <Polyline points="12 2 2 7 12 12 22 7 12 2" {...common} />
          <Polyline points="2 17 12 22 22 17" {...common} />
          <Polyline points="2 12 12 17 22 12" {...common} />
        </>
      )}
      {name === 'building' && (
        <>
          <Rect x="4" y="2" width="16" height="20" rx="2" {...common} />
          <Line x1="9" y1="6" x2="9" y2="6.01" {...common} />
          <Line x1="15" y1="6" x2="15" y2="6.01" {...common} />
          <Line x1="9" y1="10" x2="9" y2="10.01" {...common} />
          <Line x1="15" y1="10" x2="15" y2="10.01" {...common} />
          <Line x1="9" y1="14" x2="9" y2="14.01" {...common} />
          <Line x1="15" y1="14" x2="15" y2="14.01" {...common} />
          <Path d="M9 22v-4h6v4" {...common} />
        </>
      )}
      {name === 'qr' && (
        <>
          <Rect x="3" y="3" width="7" height="7" rx="1" {...common} />
          <Rect x="14" y="3" width="7" height="7" rx="1" {...common} />
          <Rect x="3" y="14" width="7" height="7" rx="1" {...common} />
          <Path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h1M20 14h1" {...common} />
        </>
      )}
      {name === 'download' && (
        <>
          <Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" {...common} />
          <Polyline points="7 10 12 15 17 10" {...common} />
          <Line x1="12" y1="15" x2="12" y2="3" {...common} />
        </>
      )}
      {name === 'calendar' && (
        <>
          <Rect x="3" y="4" width="18" height="18" rx="2" {...common} />
          <Line x1="16" y1="2" x2="16" y2="6" {...common} />
          <Line x1="8" y1="2" x2="8" y2="6" {...common} />
          <Line x1="3" y1="10" x2="21" y2="10" {...common} />
        </>
      )}
      {name === 'alert' && (
        <>
          <Path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" {...common} />
          <Line x1="12" y1="9" x2="12" y2="13" {...common} />
          <Line x1="12" y1="17" x2="12.01" y2="17" {...common} />
        </>
      )}
      {name === 'wifi-off' && (
        <>
          <Line x1="2" y1="2" x2="22" y2="22" {...common} />
          <Path d="M8.5 16.5a5 5 0 0 1 7 0" {...common} />
          <Path d="M2 8.82a15 15 0 0 1 4.17-2.65" {...common} />
          <Path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76" {...common} />
          <Line x1="12" y1="20" x2="12.01" y2="20" {...common} />
        </>
      )}
      {name === 'sync' && (
        <>
          <Polyline points="23 4 23 10 17 10" {...common} />
          <Polyline points="1 20 1 14 7 14" {...common} />
          <Path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" {...common} />
        </>
      )}
      {name === 'upload' && (
        <>
          <Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" {...common} />
          <Polyline points="17 8 12 3 7 8" {...common} />
          <Line x1="12" y1="3" x2="12" y2="15" {...common} />
        </>
      )}
      {name === 'edit' && (
        <>
          <Path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" {...common} />
          <Path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" {...common} />
        </>
      )}
      {name === 'clock' && (
        <>
          <Circle cx="12" cy="12" r="9" {...common} />
          <Polyline points="12 7 12 12 15 15" {...common} />
        </>
      )}
      {name === 'check' && <Polyline points="20 6 9 17 4 12" {...common} />}
      {name === 'close' && (
        <>
          <Line x1="18" y1="6" x2="6" y2="18" {...common} />
          <Line x1="6" y1="6" x2="18" y2="18" {...common} />
        </>
      )}
      {name === 'plus' && (
        <>
          <Line x1="12" y1="5" x2="12" y2="19" {...common} />
          <Line x1="5" y1="12" x2="19" y2="12" {...common} />
        </>
      )}
      {name === 'chevron-right' && <Polyline points="9 18 15 12 9 6" {...common} />}
      {name === 'chevron-down' && <Polyline points="6 9 12 15 18 9" {...common} />}
      {name === 'receipt' && (
        <>
          <Path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1z" {...common} />
          <Line x1="8" y1="9" x2="16" y2="9" {...common} />
          <Line x1="8" y1="13" x2="14" y2="13" {...common} />
        </>
      )}
      {name === 'bank' && (
        <>
          <Path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3" {...common} />
        </>
      )}
      {name === 'wallet' && (
        <>
          <Path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" {...common} />
          <Path d="M3 5v14a2 2 0 0 0 2 2h16v-5" {...common} />
          <Path d="M18 12a2 2 0 0 0 0 4h4v-4h-4z" {...common} />
        </>
      )}
      {name === 'logout' && (
        <>
          <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" {...common} />
          <Polyline points="16 17 21 12 16 7" {...common} />
          <Line x1="21" y1="12" x2="9" y2="12" {...common} />
        </>
      )}
      {name === 'sun' && (
        <>
          <Circle cx="12" cy="12" r="4" {...common} />
          <Line x1="12" y1="2" x2="12" y2="4" {...common} />
          <Line x1="12" y1="20" x2="12" y2="22" {...common} />
          <Line x1="4.93" y1="4.93" x2="6.34" y2="6.34" {...common} />
          <Line x1="17.66" y1="17.66" x2="19.07" y2="19.07" {...common} />
          <Line x1="2" y1="12" x2="4" y2="12" {...common} />
          <Line x1="20" y1="12" x2="22" y2="12" {...common} />
          <Line x1="6.34" y1="17.66" x2="4.93" y2="19.07" {...common} />
          <Line x1="19.07" y1="4.93" x2="17.66" y2="6.34" {...common} />
        </>
      )}
      {name === 'moon' && (
        <Path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" {...common} />
      )}
      {name === 'monitor' && (
        <>
          <Rect x="2" y="3" width="20" height="14" rx="2" {...common} />
          <Line x1="8" y1="21" x2="16" y2="21" {...common} />
          <Line x1="12" y1="17" x2="12" y2="21" {...common} />
        </>
      )}
    </Svg>
  );
};
