import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  ImageSourcePropType,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontSize, fontWeight, radii, shadows, spacing } from '../theme';

const ANALYSIS_STEPS = [
  'Preparing photo',
  'Reading shelf labels',
  'Finding food items',
  'Sorting categories',
  'Checking confidence',
];

let learnedAnalysisMs: number | null = null;

function getPlatformConstant(name: string): string {
  const constants = Platform.constants as Record<string, unknown> | undefined;
  const value = constants?.[name];
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

export function estimateAnalysisDurationMs(): number {
  if (learnedAnalysisMs) return learnedAnalysisMs;
  if (Platform.OS === 'ios') return 15000;
  if (Platform.OS !== 'android') return 20000;

  const model = getPlatformConstant('Model').toLowerCase();
  const manufacturer = getPlatformConstant('Manufacturer').toLowerCase();
  const release = Number(getPlatformConstant('Release').split('.')[0]);
  const hardware = `${manufacturer} ${model}`;

  if (
    /pixel\s(8|9)|galaxy\s?s2[3-9]|sm-s9|sm-s7|oneplus\s(11|12|13)/i.test(hardware) ||
    release >= 15
  ) {
    return 15000;
  }
  if (/pixel\s(6|7)|galaxy\s?s2[0-2]|sm-s9|sm-g99|oneplus\s(8|9|10)/i.test(hardware) || release >= 12) {
    return 22000;
  }
  return 32000;
}

export function rememberAnalysisDuration(ms: number): void {
  learnedAnalysisMs = learnedAnalysisMs ? Math.round(learnedAnalysisMs * 0.65 + ms * 0.35) : ms;
}

export default function FoodPhotoAnalysisOverlay({
  imageUri,
  estimatedMs,
  title = 'Gemma4 is analyzing pantry stock',
}: {
  imageUri: string | null;
  estimatedMs: number;
  title?: string;
}) {
  const { width, height } = Dimensions.get('window');
  const [stepIndex, setStepIndex] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const progress = useRef(new Animated.Value(0.08)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const imageMotion = useRef(new Animated.Value(0)).current;
  const sparkles = useMemo(
    () =>
      Array.from({ length: 18 }, (_, index) => ({
        id: index,
        left: (width * ((index * 29) % 100)) / 100,
        top: height * (0.18 + (index % 8) * 0.07),
        delay: (index % 9) * 80,
        size: 4 + (index % 3) * 2,
      })),
    [height, width]
  );
  const sparkleAnims = useRef(sparkles.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const startedAt = Date.now();
    progress.setValue(0.08);
    const progressRun = Animated.timing(progress, {
      toValue: 0.95,
      duration: Math.max(estimatedMs * 1.5, 8000),
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    });
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 720,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 720,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    const spinLoop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 3200,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      })
    );
    const imageLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(imageMotion, {
          toValue: 1,
          duration: 3600,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(imageMotion, {
          toValue: 0,
          duration: 3600,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    const sparkleLoop = Animated.loop(
      Animated.stagger(
        90,
        sparkleAnims.map((value, index) => {
          value.setValue(0);
          return Animated.sequence([
            Animated.delay(sparkles[index].delay),
            Animated.timing(value, {
              toValue: 1,
              duration: 900,
              easing: Easing.out(Easing.quad),
              useNativeDriver: Platform.OS !== 'web',
            }),
          ]);
        })
      )
    );

    progressRun.start();
    pulseLoop.start();
    spinLoop.start();
    imageLoop.start();
    sparkleLoop.start();
    const interval = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const expected = Math.max(estimatedMs, 8000);
      setElapsedMs(elapsed);
      setStepIndex(Math.min(Math.floor((elapsed / expected) * ANALYSIS_STEPS.length), ANALYSIS_STEPS.length - 1));
    }, 220);

    return () => {
      progressRun.stop();
      pulseLoop.stop();
      spinLoop.stop();
      imageLoop.stop();
      sparkleLoop.stop();
      clearInterval(interval);
    };
  }, [estimatedMs, imageMotion, progress, pulse, sparkleAnims, sparkles, spin]);

  const progressWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['8%', '92%'],
  });
  const pulseScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.08],
  });
  const pulseOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.7, 1],
  });
  const imageScale = imageMotion.interpolate({
    inputRange: [0, 1],
    outputRange: [1.02, 1.1],
  });
  const imageX = imageMotion.interpolate({
    inputRange: [0, 1],
    outputRange: [-8, 8],
  });
  const imageY = imageMotion.interpolate({
    inputRange: [0, 1],
    outputRange: [5, -5],
  });
  const shimmerX = imageMotion.interpolate({
    inputRange: [0, 1],
    outputRange: [-260, 260],
  });
  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const showTail = elapsedMs > estimatedMs;

  return (
    <View style={styles.analysisOverlay}>
      {sparkles.map((sparkle, index) => {
        const progressValue = sparkleAnims[index];
        return (
          <Animated.View
            key={sparkle.id}
            style={[
              styles.sparkle,
              {
                height: sparkle.size,
                left: sparkle.left,
                top: sparkle.top,
                width: sparkle.size,
                opacity: progressValue.interpolate({
                  inputRange: [0, 0.2, 0.8, 1],
                  outputRange: [0, 0.8, 0.8, 0],
                }),
                transform: [
                  {
                    scale: progressValue.interpolate({
                      inputRange: [0, 0.5, 1],
                      outputRange: [0.5, 1.45, 0.6],
                    }),
                  },
                  {
                    translateY: progressValue.interpolate({
                      inputRange: [0, 1],
                      outputRange: [10, -22],
                    }),
                  },
                ],
              },
            ]}
          />
        );
      })}
      <View style={styles.analysisPanel}>
        <View style={styles.analysisPreview}>
          {imageUri ? (
            <Animated.Image
              source={{ uri: imageUri } as ImageSourcePropType}
              style={[
                styles.analysisImage,
                {
                  transform: [
                    { scale: imageScale },
                    { translateX: imageX },
                    { translateY: imageY },
                  ],
                },
              ]}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.analysisImageFallback} />
          )}
          <Animated.View
            style={[
              styles.shimmerBand,
              {
                opacity: pulseOpacity,
                transform: [{ translateX: shimmerX }, { rotate: '-18deg' }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.sparkBadge,
              {
                opacity: pulseOpacity,
                transform: [{ scale: pulseScale }, { rotate }],
              },
            ]}
          >
            <Ionicons name="sparkles" size={22} color={colors.surface} />
          </Animated.View>
        </View>

        <Text
          style={styles.analysisTitle}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.72}
        >
          {title}
        </Text>
        <Text style={styles.analysisSubtitle}>
          {showTail ? 'Finishing model pass' : ANALYSIS_STEPS[stepIndex]}
        </Text>

        <View style={styles.progressTrack}>
          <Animated.View style={[styles.progressFill, { width: progressWidth }]} />
        </View>

        <View style={styles.analysisSteps}>
          {ANALYSIS_STEPS.map((label, index) => {
            const isDone = index < stepIndex;
            const isActive = index === stepIndex;
            return (
              <View key={label} style={styles.analysisStepRow}>
                <View
                  style={[
                    styles.analysisStepIcon,
                    isDone && styles.analysisStepIconDone,
                    isActive && styles.analysisStepIconActive,
                  ]}
                >
                  <Ionicons
                    name={isDone ? 'checkmark' : isActive ? 'sparkles' : 'ellipse'}
                    size={isActive ? 12 : 10}
                    color={isDone || isActive ? colors.surface : colors.textMuted}
                  />
                </View>
                <Text
                  style={[
                    styles.analysisStepText,
                    isDone && styles.analysisStepTextDone,
                    isActive && styles.analysisStepTextActive,
                  ]}
                >
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  analysisOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: spacing.md,
    zIndex: 100,
    elevation: 100,
  },
  sparkle: {
    backgroundColor: colors.accent,
    borderRadius: radii.full,
    position: 'absolute',
  },
  analysisPanel: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    maxWidth: 420,
    padding: spacing.lg,
    width: '100%',
    ...shadows.lg,
  },
  analysisPreview: {
    borderRadius: radii.lg,
    height: 184,
    marginBottom: spacing.md,
    overflow: 'hidden',
    width: '100%',
  },
  analysisImage: {
    height: '100%',
    width: '100%',
  },
  analysisImageFallback: {
    backgroundColor: colors.primaryLight,
    height: '100%',
    width: '100%',
  },
  shimmerBand: {
    backgroundColor: 'rgba(255,255,255,0.28)',
    height: 260,
    position: 'absolute',
    top: -34,
    width: 74,
  },
  sparkBadge: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderColor: colors.surface,
    borderRadius: radii.full,
    borderWidth: 3,
    height: 48,
    justifyContent: 'center',
    position: 'absolute',
    right: spacing.md,
    top: spacing.md,
    width: 48,
  },
  analysisTitle: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    marginBottom: spacing.xs,
    textAlign: 'center',
    width: '100%',
  },
  analysisSubtitle: {
    color: colors.primary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  progressTrack: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.full,
    height: 12,
    marginBottom: spacing.md,
    overflow: 'hidden',
    width: '100%',
  },
  progressFill: {
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    height: '100%',
  },
  analysisSteps: {
    alignSelf: 'stretch',
    gap: spacing.sm,
  },
  analysisStepRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  analysisStepIcon: {
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.full,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  analysisStepIconDone: {
    backgroundColor: colors.success,
  },
  analysisStepIconActive: {
    backgroundColor: colors.accent,
  },
  analysisStepText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  analysisStepTextDone: {
    color: colors.textSecondary,
  },
  analysisStepTextActive: {
    color: colors.text,
    fontWeight: fontWeight.bold,
  },
});
