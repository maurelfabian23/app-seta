// src/components/AnimatedSplashOverlay.tsx
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

export const SETA_MARK_BG = '#E30001';
export const SETA_MARK_S_PATH =
  'M 118.00 44.50 L 116.55 54.50 L 67.50 54.50 ' +
  'C 64.13 54.50, 61.00 57.09, 60.54 60.25 ' +
  'L 59.96 64.25 ' +
  'C 59.50 67.41, 61.88 70.00, 65.25 70.00 ' +
  'L 97.28 70.00 ' +
  'C 106.08 70.00, 112.56 74.95, 111.68 81.00 ' +
  'L 109.75 94.30 ' +
  'C 108.88 100.35, 100.96 105.30, 92.16 105.30 ' +
  'L 32.25 105.30 L 33.70 95.30 L 85.73 95.30 ' +
  'C 89.10 95.30, 92.23 92.71, 92.69 89.55 ' +
  'L 93.31 85.30 ' +
  'C 93.77 82.14, 91.39 79.55, 88.02 79.55 ' +
  'L 55.74 79.55 ' +
  'C 46.94 79.55, 40.46 74.60, 41.34 68.55 ' +
  'L 43.23 55.50 ' +
  'C 44.11 49.45, 52.02 44.50, 60.82 44.50 Z';

const S_PATH_LENGTH = 462;
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

const AnimatedPath = Animated.createAnimatedComponent(Path);

interface AnimatedSplashOverlayProps {
  isLoading: boolean;
}

function getWebReducedMotion(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const AnimatedSplashOverlay: React.FC<AnimatedSplashOverlayProps> = ({ isLoading }) => {
  const [visible, setVisible] = useState(true);
  const [isDismissing, setIsDismissing] = useState(false);
  const [introFinished, setIntroFinished] = useState(false);
  const [reduceMotion, setReduceMotion] = useState<boolean>(getWebReducedMotion);

  const overlayOpacity = useRef(new Animated.Value(1)).current;
  const contentScale = useRef(new Animated.Value(1)).current;
  const badgeScale = useRef(new Animated.Value(reduceMotion ? 1 : 0.88)).current;
  const badgeOpacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const strokeDashoffset = useRef(new Animated.Value(reduceMotion ? 0 : S_PATH_LENGTH)).current;
  const strokeOpacity = useRef(new Animated.Value(reduceMotion ? 0 : 1)).current;
  const fillOpacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const labelOpacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const labelTranslateY = useRef(new Animated.Value(reduceMotion ? 0 : 6)).current;
  const pulseAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const hasDismissedRef = useRef(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active && enabled) {
          setReduceMotion(true);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      badgeScale.setValue(1);
      badgeOpacity.setValue(1);
      strokeDashoffset.setValue(0);
      strokeOpacity.setValue(0);
      fillOpacity.setValue(1);
      labelOpacity.setValue(1);
      labelTranslateY.setValue(0);

      const timer = setTimeout(() => {
        setIntroFinished(true);
      }, 280);
      return () => clearTimeout(timer);
    }

    const intro = Animated.sequence([
      Animated.parallel([
        Animated.timing(badgeOpacity, {
          toValue: 1,
          duration: 220,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.spring(badgeScale, {
          toValue: 1,
          damping: 16,
          stiffness: 180,
          mass: 0.9,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.sequence([
          Animated.delay(110),
          Animated.timing(strokeDashoffset, {
            toValue: 0,
            duration: 560,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
          }),
        ]),
        Animated.sequence([
          Animated.delay(480),
          Animated.parallel([
            Animated.timing(fillOpacity, {
              toValue: 1,
              duration: 360,
              easing: Easing.out(Easing.quad),
              useNativeDriver: false,
            }),
            Animated.timing(strokeOpacity, {
              toValue: 0,
              duration: 360,
              easing: Easing.out(Easing.quad),
              useNativeDriver: false,
            }),
            Animated.timing(labelOpacity, {
              toValue: 1,
              duration: 320,
              easing: Easing.out(Easing.quad),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(labelTranslateY, {
              toValue: 0,
              duration: 320,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
          ]),
        ]),
      ]),
      Animated.delay(300),
    ]);

    intro.start(({ finished }) => {
      if (finished) {
        setIntroFinished(true);
      }
    });

    return () => {
      intro.stop();
    };
  }, [
    reduceMotion,
    badgeOpacity,
    badgeScale,
    strokeDashoffset,
    fillOpacity,
    strokeOpacity,
    labelOpacity,
    labelTranslateY,
  ]);

  // Subtle idle pulse only if auth/session is still loading after the intro finishes
  useEffect(() => {
    if (!introFinished || !isLoading || reduceMotion || hasDismissedRef.current) {
      pulseAnimRef.current?.stop();
      pulseAnimRef.current = null;
      return;
    }

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(badgeScale, {
            toValue: 1.028,
            duration: 850,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(badgeOpacity, {
            toValue: 0.9,
            duration: 850,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
        Animated.parallel([
          Animated.timing(badgeScale, {
            toValue: 1,
            duration: 850,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(badgeOpacity, {
            toValue: 1,
            duration: 850,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
      ])
    );

    pulseAnimRef.current = pulse;
    pulse.start();

    return () => {
      pulse.stop();
      pulseAnimRef.current = null;
    };
  }, [introFinished, isLoading, reduceMotion, badgeScale, badgeOpacity]);

  // Clean fade-out once both intro and initial auth loading have completed
  useEffect(() => {
    if (!introFinished || isLoading || hasDismissedRef.current) {
      return;
    }

    hasDismissedRef.current = true;
    pulseAnimRef.current?.stop();
    setIsDismissing(true);

    const exitDuration = reduceMotion ? 160 : 260;

    Animated.parallel([
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: exitDuration,
        easing: Easing.out(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(contentScale, {
        toValue: reduceMotion ? 1 : 1.03,
        duration: exitDuration,
        easing: Easing.out(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start(() => {
      setVisible(false);
    });
  }, [introFinished, isLoading, reduceMotion, overlayOpacity, contentScale]);

  if (!visible) {
    return null;
  }

  return (
    <Animated.View
      pointerEvents={isDismissing ? 'none' : 'auto'}
      accessibilityRole="progressbar"
      accessibilityLabel="Iniciando SETA Aragua"
      style={[styles.overlay, { opacity: overlayOpacity }]}
    >
      <Animated.View style={[styles.centerWrap, { transform: [{ scale: contentScale }] }]}>
        <Animated.View
          style={[
            styles.badgeShadow,
            {
              opacity: badgeOpacity,
              transform: [{ scale: badgeScale }],
            },
          ]}
        >
          <Svg width={96} height={96} viewBox="0 0 150 150" accessibilityElementsHidden>
            <Rect x={0} y={0} width={150} height={150} rx={30} fill={SETA_MARK_BG} />
            <AnimatedPath
              d={SETA_MARK_S_PATH}
              fill="#FFFFFF"
              fillOpacity={fillOpacity}
              stroke="#FFFFFF"
              strokeWidth={2.6}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={S_PATH_LENGTH}
              strokeDashoffset={strokeDashoffset}
              strokeOpacity={strokeOpacity}
            />
          </Svg>
        </Animated.View>

        <Animated.Text
          style={[
            styles.brandLabel,
            {
              opacity: labelOpacity,
              transform: [{ translateY: labelTranslateY }],
            },
          ]}
        >
          SETA Aragua
        </Animated.Text>
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#0B1120',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    zIndex: 50,
  },
  centerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeShadow: {
    borderRadius: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.38,
    shadowRadius: 18,
    elevation: 10,
  },
  brandLabel: {
    marginTop: 18,
    color: '#cbd5e1',
    fontSize: 15,
    fontWeight: '600',
  },
});
