import { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useDonationFlowStore } from '../../../src/store/donationFlowStore';
import { colors, fontSize, fontWeight, radii, shadows, spacing } from '../../../src/theme';

const CONFETTI_COLORS = [
  colors.primary,
  colors.accent,
  colors.success,
  '#1A73E8',
  '#EC4899',
  '#F97316',
  '#7C3AED',
];

function ConfettiBurst() {
  const { width, height } = Dimensions.get('window');
  const pieces = useMemo(
    () =>
      Array.from({ length: 44 }, (_, index) => ({
        id: index,
        left: (width * ((index * 37) % 100)) / 100,
        drift: ((index % 9) - 4) * 22,
        delay: (index % 11) * 36,
        color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
        size: 7 + (index % 4) * 2,
        startY: -28 - (index % 5) * 18,
        endY: height * (0.54 + (index % 6) * 0.045),
        rotate: index % 2 === 0 ? '540deg' : '-540deg',
      })),
    [height, width]
  );
  const animations = useRef(pieces.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    Animated.stagger(
      12,
      animations.map((value, index) => {
        value.setValue(0);
        return Animated.timing(value, {
          toValue: 1,
          duration: 1450 + (index % 5) * 90,
          delay: pieces[index].delay,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: Platform.OS !== 'web',
        });
      })
    ).start();
  }, [animations, pieces]);

  return (
    <View style={styles.confettiLayer}>
      {pieces.map((piece, index) => {
        const progress = animations[index];
        return (
          <Animated.View
            key={piece.id}
            style={[
              styles.confettiPiece,
              {
                left: piece.left,
                width: piece.size,
                height: piece.size * 1.8,
                borderRadius: piece.size > 9 ? 2 : piece.size / 2,
                backgroundColor: piece.color,
                opacity: progress.interpolate({
                  inputRange: [0, 0.12, 0.78, 1],
                  outputRange: [0, 1, 1, 0],
                }),
                transform: [
                  {
                    translateX: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, piece.drift],
                    }),
                  },
                  {
                    translateY: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [piece.startY, piece.endY],
                    }),
                  },
                  {
                    rotate: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0deg', piece.rotate],
                    }),
                  },
                ],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

export default function DonationThanksScreen() {
  const router = useRouter();
  const { pantry, points, total, photoUri } = useLocalSearchParams<{
    pantry?: string;
    points?: string;
    total?: string;
    photoUri?: string;
  }>();
  const completionPhotoUri = useDonationFlowStore((state) => state.completionPhotoUri);
  const resetDonationFlow = useDonationFlowStore((state) => state.resetDonationFlow);
  const awardedPoints = points || '10';
  const hasTotal = Boolean(total?.trim());
  const displayedPhotoUri = completionPhotoUri || photoUri;

  return (
    <SafeAreaView style={styles.safe}>
      <ConfettiBurst />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Ionicons name="trophy" size={64} color={colors.accent} />
          </View>
          <Text style={styles.title}>Thank you for donating</Text>
          <Text style={styles.subtitle}>
            {pantry ? `Your donation to ${pantry} was recorded.` : 'Your donation was recorded.'}
          </Text>

          {displayedPhotoUri ? (
            <View style={styles.photoWrap}>
              <Image source={{ uri: displayedPhotoUri }} style={styles.donationPhoto} />
            </View>
          ) : null}

          <View style={styles.pointsAward}>
            <Ionicons name="sparkles" size={18} color={colors.warning} />
            <Text style={styles.pointsAwardText}>+{awardedPoints} points</Text>
            {hasTotal && <Text style={styles.pointsTotalText}>{total} total</Text>}
          </View>

          <Pressable
            style={styles.primaryAction}
            onPress={() => {
              resetDonationFlow();
              router.replace('/(tabs)/donate' as never);
            }}
          >
            <Ionicons name="add-circle-outline" size={18} color={colors.surface} />
            <Text style={styles.primaryActionText}>Donate More Food</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.md,
    paddingBottom: 132,
  },
  card: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    ...shadows.lg,
  },
  iconWrap: {
    alignItems: 'center',
    backgroundColor: colors.accentLight,
    borderRadius: radii.full,
    height: 112,
    justifyContent: 'center',
    width: 112,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    marginTop: spacing.md,
    textAlign: 'center',
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
    lineHeight: 20,
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  photoWrap: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderRadius: radii.lg,
    borderWidth: 1,
    marginTop: spacing.md,
    overflow: 'hidden',
    width: '100%',
  },
  donationPhoto: {
    aspectRatio: 4 / 3,
    width: '100%',
  },
  pointsAward: {
    alignItems: 'center',
    backgroundColor: colors.accentLight,
    borderRadius: radii.full,
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  pointsAwardText: {
    color: colors.warning,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  pointsTotalText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  primaryAction: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    width: '100%',
    ...shadows.sm,
  },
  primaryActionText: {
    color: colors.surface,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  confettiLayer: {
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    pointerEvents: 'none',
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 10,
  },
  confettiPiece: {
    position: 'absolute',
    top: 0,
  },
});
