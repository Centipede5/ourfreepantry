import { useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import MapView from '../../../src/components/MapView';
import { useLocation } from '../../../src/hooks/useLocation';
import { usePantries } from '../../../src/hooks/usePantries';
import {
  categoriesToDonationItems,
  getDemandMatches,
  type DonationItem,
  type DemandMatch,
} from '../../../src/services/demandMatching';
import { getMockDonationAnalysis } from '../../../src/services/mockFoodAnalysis';
import { colors, fontSize, fontWeight, radii, shadows, spacing } from '../../../src/theme';
import type { Gemma4Response } from '../../../src/types/gemma4';

function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)}m away`;
  return `${km.toFixed(1)}km away`;
}

function confidenceLabel(score: number): string {
  if (score >= 85) return 'Excellent match';
  if (score >= 72) return 'Strong match';
  if (score >= 58) return 'Useful match';
  return 'General option';
}

function MatchCard({
  match,
  index,
  onDonateHere,
}: {
  match: DemandMatch;
  index: number;
  onDonateHere: () => void;
}) {
  const hasSpecificMatch = match.specificDemandScore !== null;

  return (
    <View style={[styles.matchCard, hasSpecificMatch && styles.matchCardHighlighted]}>
      <View style={styles.matchTop}>
        <View style={[styles.rankBadge, { backgroundColor: match.markerColor }]}>
          <Text style={styles.rankText}>{index + 1}</Text>
        </View>
        <View style={styles.matchTitleWrap}>
          <Text style={styles.matchName} numberOfLines={2}>{match.pantry.name}</Text>
          <Text style={styles.matchAddress} numberOfLines={1}>{match.pantry.address}</Text>
        </View>
        <View style={styles.scoreBadge}>
          <Text style={styles.scoreNumber}>{match.overallScore}</Text>
          <Text style={styles.scoreLabel}>score</Text>
        </View>
      </View>

      <View style={styles.demandRows}>
        <View style={styles.demandPill}>
          <Ionicons name="flash" size={13} color={colors.warning} />
          <Text style={styles.demandPillText}>{match.globalLabel}</Text>
        </View>
        <View style={[styles.demandPill, hasSpecificMatch && styles.matchedDemandPill]}>
          <Ionicons
            name={hasSpecificMatch ? 'checkmark-circle' : 'basket'}
            size={13}
            color={hasSpecificMatch ? colors.surface : colors.primary}
          />
          <Text style={[styles.demandPillText, hasSpecificMatch && styles.matchedDemandPillText]}>
            {match.specificLabel}
          </Text>
        </View>
      </View>

      {hasSpecificMatch && match.matchedCategories.length > 0 && (
        <View style={styles.matchReason}>
          <Ionicons name="sparkles" size={15} color={colors.success} />
          <Text style={styles.matchReasonText}>
            Matches your donation: {match.matchedCategories.join(', ')}
          </Text>
        </View>
      )}

      <View style={styles.matchMeta}>
        <Text style={styles.distanceText}>{formatDistance(match.distanceKm)}</Text>
        <Text style={styles.matchQuality}>{confidenceLabel(match.overallScore)}</Text>
      </View>

      <View style={styles.directionsRow}>
        <Pressable
          style={styles.directionsBtn}
          onPress={onDonateHere}
        >
          <Ionicons name="storefront" size={16} color={colors.surface} />
          <Text style={styles.directionsText}>Donate Here</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function DonateFoodScreen() {
  const router = useRouter();
  const [analysis, setAnalysis] = useState<Gemma4Response | null>(null);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [skippedPhoto, setSkippedPhoto] = useState(false);
  const { pantries } = usePantries();
  const { coords, getDistance } = useLocation();

  const donationItems = useMemo<DonationItem[]>(
    () => (analysis ? categoriesToDonationItems(analysis.categories) : []),
    [analysis]
  );

  const matches = useMemo(
    () => getDemandMatches(pantries, donationItems, getDistance),
    [donationItems, getDistance, pantries]
  );

  const markerColors = useMemo(
    () =>
      matches.reduce<Record<number, string>>((colorsByPantry, match) => {
        colorsByPantry[match.pantry.id] = match.markerColor;
        return colorsByPantry;
      }, {}),
    [matches]
  );

  const pantryDetails = useMemo(
    () =>
      matches.reduce<Record<number, { categories: string[]; distanceKm?: number }>>(
        (details, match) => {
          details[match.pantry.id] = {
            categories: [match.globalLabel, match.specificLabel],
            distanceKm: match.distanceKm,
          };
          return details;
        },
        {}
      ),
    [matches]
  );

  function applyMockAnalysis(uri: string | null = null) {
    setImageUri(uri);
    setAnalysis(getMockDonationAnalysis());
    setSkippedPhoto(false);
  }

  function skipPhoto() {
    setImageUri(null);
    setAnalysis(null);
    setSkippedPhoto(true);
  }

  function reset() {
    setImageUri(null);
    setAnalysis(null);
    setSkippedPhoto(false);
  }

  async function takePhoto() {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow camera access to continue.');
      return;
    }

    const res = await ImagePicker.launchCameraAsync({ quality: 0.8 });
    if (!res.canceled && res.assets[0]) {
      applyMockAnalysis(res.assets[0].uri);
    }
  }

  async function choosePhoto() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow photo access to continue.');
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (!res.canceled && res.assets[0]) {
      applyMockAnalysis(res.assets[0].uri);
    }
  }

  function removeCategory(categoryName: string) {
    if (!analysis) return;
    const categories = analysis.categories.filter((category) => category.name !== categoryName);
    setAnalysis({ ...analysis, categories });
    if (categories.length === 0) setSkippedPhoto(true);
  }

  const hasDonationItems = donationItems.length > 0;
  const showRankings = hasDonationItems || skippedPhoto;
  const mappedPantries = matches.map((match) => ({ ...match.pantry, distance: match.distanceKm }));

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>Donation routing</Text>
            <Text style={styles.title}>Donate Food</Text>
            <Text style={styles.subtitle}>Find the best nearby place for what you have.</Text>
          </View>
          {(analysis || skippedPhoto) && (
            <Pressable style={styles.resetBtn} onPress={reset}>
              <Ionicons name="refresh" size={16} color={colors.primary} />
              <Text style={styles.resetText}>Reset</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.photoPanel}>
          <View style={styles.photoIcon}>
            {imageUri ? (
              <Image source={{ uri: imageUri }} style={styles.photoPreview} />
            ) : (
              <Ionicons name="camera" size={42} color={colors.primary} />
            )}
          </View>
          <View style={styles.photoTextWrap}>
            <Text style={styles.panelTitle}>What are you donating?</Text>
            <Text style={styles.panelCopy}>
              Add an optional photo, use the mock sample, or skip to rank by general pantry activity.
            </Text>
          </View>
          <View style={styles.actionGrid}>
            <Pressable style={styles.primaryAction} onPress={takePhoto}>
              <Ionicons name="camera" size={17} color={colors.surface} />
              <Text style={styles.primaryActionText}>Take Photo</Text>
            </Pressable>
            <Pressable style={styles.secondaryAction} onPress={choosePhoto}>
              <Ionicons name="images-outline" size={17} color={colors.primary} />
              <Text style={styles.secondaryActionText}>Choose Photo</Text>
            </Pressable>
            <Pressable style={styles.secondaryAction} onPress={() => applyMockAnalysis()}>
              <Ionicons name="sparkles" size={17} color={colors.primary} />
              <Text style={styles.secondaryActionText}>Use Mock Sample</Text>
            </Pressable>
            <Pressable style={styles.secondaryAction} onPress={skipPhoto}>
              <Ionicons name="play-skip-forward-outline" size={17} color={colors.primary} />
              <Text style={styles.secondaryActionText}>Skip</Text>
            </Pressable>
          </View>
        </View>

        {analysis && (
          <View style={styles.detectedPanel}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Detected Donation</Text>
              <Pressable onPress={() => applyMockAnalysis()}>
                <Text style={styles.linkText}>Restore sample</Text>
              </Pressable>
            </View>
            <Text style={styles.detectedCaption}>{analysis.rawCaption}</Text>
            <View style={styles.itemChips}>
              {analysis.categories.map((category) => (
                <Pressable
                  key={category.name}
                  style={styles.itemChip}
                  onPress={() => removeCategory(category.name)}
                >
                  <Text style={styles.itemChipText}>
                    {category.name}: {category.items.join(', ')}
                  </Text>
                  <Ionicons name="close-circle" size={16} color={colors.primary} />
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {skippedPhoto && !analysis && (
          <View style={styles.detectedPanel}>
            <Text style={styles.sectionTitle}>General Donation Ranking</Text>
            <Text style={styles.detectedCaption}>
              No items added. Rankings are based on pantry activity and distance.
            </Text>
          </View>
        )}

        {showRankings ? (
          <>
            <View style={styles.mapCard}>
              <MapView
                pantries={mappedPantries}
                centerLat={coords.lat}
                centerLng={coords.lng}
                pantryDetails={pantryDetails}
                markerColors={markerColors}
                style={styles.map}
              />
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Best Matches</Text>
              <Text style={styles.sectionMeta}>{matches.length} nearby</Text>
            </View>

            {matches.map((match, index) => (
              <MatchCard
                key={match.pantry.id}
                match={match}
                index={index}
                onDonateHere={() => router.push(`/(tabs)/discovery/${match.pantry.id}` as never)}
              />
            ))}
          </>
        ) : (
          <View style={styles.emptyState}>
            <Ionicons name="basket-outline" size={38} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>Start with a photo or sample</Text>
            <Text style={styles.emptyCopy}>
              The ranked map appears after the app knows what donation mode to use.
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: {
    padding: spacing.md,
    paddingBottom: 132,
    gap: spacing.md,
  },
  header: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: spacing.lg,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    textTransform: 'uppercase',
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xxxl,
    fontWeight: fontWeight.bold,
    marginTop: 2,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    lineHeight: 19,
    marginTop: 3,
  },
  resetBtn: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.full,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...shadows.sm,
  },
  resetText: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  photoPanel: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.md,
    ...shadows.md,
  },
  photoIcon: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: radii.xl,
    height: 120,
    justifyContent: 'center',
    marginBottom: spacing.md,
    overflow: 'hidden',
    width: 120,
  },
  photoPreview: {
    height: '100%',
    width: '100%',
  },
  photoTextWrap: {
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  panelTitle: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    textAlign: 'center',
  },
  panelCopy: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  primaryAction: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    flexDirection: 'row',
    flexGrow: 1,
    gap: spacing.xs,
    justifyContent: 'center',
    minWidth: '47%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    ...shadows.sm,
  },
  primaryActionText: {
    color: colors.surface,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  secondaryAction: {
    alignItems: 'center',
    backgroundColor: colors.surfaceTint,
    borderColor: colors.borderStrong,
    borderRadius: radii.full,
    borderWidth: 1,
    flexDirection: 'row',
    flexGrow: 1,
    gap: spacing.xs,
    justifyContent: 'center',
    minWidth: '47%',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.md,
  },
  secondaryActionText: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  detectedPanel: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.md,
    ...shadows.sm,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
  },
  sectionMeta: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  linkText: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  detectedCaption: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginTop: spacing.sm,
  },
  itemChips: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  itemChip: {
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: radii.lg,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  itemChipText: {
    color: colors.primaryDark,
    flex: 1,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    lineHeight: 18,
  },
  mapCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    height: 280,
    overflow: 'hidden',
    ...shadows.md,
  },
  map: {
    flex: 1,
  },
  matchCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.md,
    ...shadows.sm,
  },
  matchCardHighlighted: {
    borderColor: colors.success,
    borderWidth: 2,
  },
  matchTop: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  rankBadge: {
    alignItems: 'center',
    borderRadius: radii.full,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  rankText: {
    color: colors.surface,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  matchTitleWrap: {
    flex: 1,
  },
  matchName: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  matchAddress: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    marginTop: 2,
  },
  scoreBadge: {
    alignItems: 'center',
    backgroundColor: colors.accentLight,
    borderRadius: radii.md,
    minWidth: 50,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  scoreNumber: {
    color: colors.warning,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
  },
  scoreLabel: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
  },
  demandRows: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  demandPill: {
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.full,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
  },
  matchedDemandPill: {
    backgroundColor: colors.success,
  },
  demandPillText: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
  matchedDemandPillText: {
    color: colors.surface,
  },
  matchReason: {
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: radii.lg,
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  matchReasonText: {
    color: colors.primaryDark,
    flex: 1,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    lineHeight: 18,
  },
  matchMeta: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.md,
  },
  distanceText: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  matchQuality: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  directionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  directionsBtn: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    flex: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    paddingVertical: spacing.sm + 2,
  },
  directionsText: {
    color: colors.surface,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  emptyState: {
    alignItems: 'center',
    backgroundColor: colors.surfaceTint,
    borderColor: colors.border,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    marginTop: spacing.sm,
  },
  emptyCopy: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
});
