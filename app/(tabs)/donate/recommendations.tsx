import { useMemo } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import MapView from '../../../src/components/MapView';
import PantryFullnessMeter from '../../../src/components/PantryFullnessMeter';
import { useLocation } from '../../../src/hooks/useLocation';
import { usePantries } from '../../../src/hooks/usePantries';
import {
  categoriesToDonationItems,
  getDemandMatches,
  getDonationSpotBadgeLabels,
  getDonationSpotHighlights,
  type DonationItem,
  type DemandMatch,
  type DonationSpotBadgeLabel,
} from '../../../src/services/demandMatching';
import { useAuthStore } from '../../../src/store/authStore';
import { useDonationFlowStore } from '../../../src/store/donationFlowStore';
import { colors, fontSize, fontWeight, radii, shadows, spacing } from '../../../src/theme';
import {
  DEFAULT_DONATION_TRAVEL_DISTANCE_MI,
  formatDonationTravelDistanceMiles,
} from '../../../src/utils/donationPreferences';
import { pantryHoursLabel } from '../../../src/utils/pantryHours';

const DONATION_RADIUS_KM = 50;
const DONATION_RESULT_LIMIT = 80;

type DetectedDonationRow = {
  categoryIndex: number;
  itemIndex: number | null;
  categoryName: string;
  label: string;
};

function formatDistance(km: number): string {
  const miles = km * 0.621371;
  if (miles < 0.1) return `${Math.round(miles * 5280)} ft away`;
  return `${miles.toFixed(1)} mi away`;
}

function confidenceLabel(score: number): string {
  if (score >= 85) return 'Priority donation spot';
  if (score >= 72) return 'Strong donation spot';
  if (score >= 58) return 'Useful donation spot';
  return 'General donation spot';
}

function formatRankValue(miles: number): string {
  if (miles < 10) return miles.toFixed(1);
  return String(Math.round(miles));
}

function donationFoodLabel(donationItems: DonationItem[]): string {
  const itemNames = donationItems.flatMap((item) => item.items).filter(Boolean);
  if (itemNames.length > 0) {
    const visibleItems = itemNames.slice(0, 2).join(' + ');
    const remaining = itemNames.length - 2;
    return remaining > 0 ? `${visibleItems} + ${remaining} more` : visibleItems;
  }

  const categories = donationItems.map((item) => item.category).filter(Boolean);
  if (categories.length > 0) return categories.slice(0, 2).join(' + ');
  return 'your donation';
}

function MatchCard({
  match,
  badges,
  index,
  onDonateHere,
}: {
  match: DemandMatch;
  badges: DonationSpotBadgeLabel[];
  index: number;
  onDonateHere: () => void;
}) {
  const hasSpecificMatch = match.specificDemandScore !== null;

  return (
    <View
      style={[
        styles.matchCard,
        badges.length > 0 && styles.matchCardWithBadges,
        hasSpecificMatch && styles.matchCardHighlighted,
      ]}
    >
      {badges.length > 0 && (
        <View style={styles.spotBadgeRow}>
          {badges.map((badge) => (
            <View
              key={badge}
              style={[
                styles.spotBadge,
                badge === 'best donation spot' ? styles.bestSpotBadge : styles.closestSpotBadge,
              ]}
            >
              <Ionicons
                name={badge === 'best donation spot' ? 'ribbon' : 'navigate'}
                size={12}
                color={badge === 'best donation spot' ? colors.surface : colors.primary}
              />
              <Text
                style={[
                  styles.spotBadgeText,
                  badge === 'best donation spot' && styles.bestSpotBadgeText,
                ]}
              >
                {badge}
              </Text>
            </View>
          ))}
        </View>
      )}

      <View style={styles.matchTop}>
        <View style={[styles.rankBadge, { backgroundColor: match.markerColor }]}>
          <Text style={styles.rankText}>{index + 1}</Text>
        </View>
        <View style={styles.matchTitleWrap}>
          <Text style={styles.matchName} numberOfLines={2}>{match.pantry.name}</Text>
          <Text style={styles.matchAddress} numberOfLines={1}>{match.pantry.address}</Text>
        </View>
        <View style={styles.scoreBadge}>
          <Text style={styles.scoreNumber}>{formatRankValue(match.donationRankValueMiles)}</Text>
          <Text style={styles.scoreLabel}>value mi</Text>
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
        <View style={styles.hoursPill}>
          <Ionicons name="time-outline" size={13} color={colors.textSecondary} />
          <Text style={styles.hoursPillText}>{pantryHoursLabel(match.pantry.hoursType)}</Text>
        </View>
        <Text style={styles.matchQuality}>{confidenceLabel(match.overallScore)}</Text>
      </View>

      <View style={styles.matchFullness}>
        <PantryFullnessMeter percent={match.pantry.fullnessPercent} compact />
      </View>

      <View style={styles.directionsRow}>
        <Pressable
          style={styles.directionsBtn}
          onPress={onDonateHere}
        >
          <Ionicons name="storefront" size={16} color={colors.surface} />
          <Text style={styles.directionsText}>Donate Now</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function DonationRecommendationsScreen() {
  const router = useRouter();
  const { coords, getDistance } = useLocation();
  const donationTravelDistanceMiles = useAuthStore(
    (s) => s.currentUser?.donationTravelDistanceMiles ?? DEFAULT_DONATION_TRAVEL_DISTANCE_MI
  );
  const { pantries } = usePantries(undefined, {
    center: coords,
    radiusKm: DONATION_RADIUS_KM,
    limit: DONATION_RESULT_LIMIT,
  });
  const { analysis, imageUri, skippedPhoto, updateAnalysis, resetDonationFlow } = useDonationFlowStore();

  const donationItems = useMemo<DonationItem[]>(
    () => (analysis ? categoriesToDonationItems(analysis.categories) : []),
    [analysis]
  );

  const detectedDonationRows = useMemo<DetectedDonationRow[]>(
    () =>
      analysis
        ? analysis.categories.flatMap<DetectedDonationRow>((category, categoryIndex) => {
            if (category.items.length === 0) {
              return [
                {
                  categoryIndex,
                  itemIndex: null,
                  categoryName: category.name,
                  label: category.name,
                },
              ];
            }

            return category.items.map((item, itemIndex) => ({
              categoryIndex,
              itemIndex,
              categoryName: category.name,
              label: item,
            }));
          })
        : [],
    [analysis]
  );

  const matches = useMemo(
    () => getDemandMatches(pantries, donationItems, getDistance, {}, donationTravelDistanceMiles),
    [donationItems, donationTravelDistanceMiles, getDistance, pantries]
  );

  const donationHighlights = useMemo(() => getDonationSpotHighlights(matches), [matches]);

  const markerColors = useMemo(
    () =>
      matches.reduce<Record<string, string>>((colorsByPantry, match) => {
        colorsByPantry[match.pantry.id] = match.markerColor;
        return colorsByPantry;
      }, {}),
    [matches]
  );

  const pantryDetails = useMemo(
    () =>
      matches.reduce<Record<string, { categories: string[]; distanceKm?: number }>>(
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

  function removeDetectedItem(categoryIndex: number, itemIndex: number | null) {
    updateAnalysis((current) => {
      if (!current) return current;

      const categories = current.categories
        .map((category, index) => {
          if (index !== categoryIndex) return category;
          if (itemIndex === null) return { ...category, items: [] };

          return {
            ...category,
            items: category.items.filter((_, currentItemIndex) => currentItemIndex !== itemIndex),
          };
        })
        .filter((category) => category.items.length > 0);

      return {
        ...current,
        categories,
      };
    });
  }

  function startOver() {
    resetDonationFlow();
    router.replace('/(tabs)/donate' as never);
  }

  const hasDonationItems = donationItems.length > 0;
  const shouldShowMatches = analysis !== null || skippedPhoto;
  const donationLabel = donationFoodLabel(donationItems);
  const mappedPantries = matches.map((match) => ({ ...match.pantry, distance: match.distanceKm }));
  const travelPreferenceLabel = formatDonationTravelDistanceMiles(donationTravelDistanceMiles);

  if (!analysis && !skippedPhoto) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}>
            <Ionicons name="basket-outline" size={34} color={colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>Start with your donation</Text>
          <Text style={styles.emptyCopy}>Add a photo or skip first so we can recommend nearby pantries.</Text>
          <Pressable style={styles.emptyButton} onPress={startOver}>
            <Text style={styles.emptyButtonText}>Go to Donate Food</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.headerTitleWrap}>
            <Text style={styles.eyebrow}>Donation routing</Text>
            <Text style={styles.title}>Donation Recommendations</Text>
            <Text style={styles.subtitle}>
              {skippedPhoto
                ? `Nearby pantries ranked by distance and fullness using ${travelPreferenceLabel} mi.`
                : `Review detected items, then choose a pantry. Ranking uses ${travelPreferenceLabel} mi.`}
            </Text>
          </View>
          <Pressable style={styles.resetBtn} onPress={startOver}>
            <Ionicons name="refresh" size={16} color={colors.primary} />
            <Text style={styles.resetText}>Start over</Text>
          </Pressable>
        </View>

        {!skippedPhoto && (
          <View style={styles.detectedPanel}>
            <View style={styles.detectedHeader}>
              <View style={styles.detectedTitleRow}>
                <View style={styles.detectedIcon}>
                  {imageUri ? (
                    <Image source={{ uri: imageUri }} style={styles.detectedPhoto} />
                  ) : (
                    <Ionicons name="list" size={20} color={colors.sky} />
                  )}
                </View>
                <View style={styles.detectedTitleText}>
                  <Text style={styles.detectedTitle}>Detected donation items</Text>
                  <Text style={styles.detectedSubtitle}>
                    Remove anything that should not be used for pantry matching.
                  </Text>
                </View>
              </View>
              <Text style={styles.detectedCount}>
                {detectedDonationRows.length} {detectedDonationRows.length === 1 ? 'item' : 'items'}
              </Text>
            </View>

            {detectedDonationRows.length > 0 ? (
              <View style={styles.detectedList}>
                {detectedDonationRows.map((item) => (
                  <View
                    key={`${item.categoryIndex}-${item.itemIndex ?? 'category'}-${item.label}`}
                    style={styles.detectedItemRow}
                  >
                    <View style={styles.detectedItemText}>
                      <Text style={styles.detectedItemName} numberOfLines={2}>{item.label}</Text>
                      <Text style={styles.detectedItemCategory} numberOfLines={1}>
                        {item.categoryName}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityLabel={`Remove ${item.label}`}
                      accessibilityRole="button"
                      hitSlop={8}
                      style={styles.removeItemButton}
                      onPress={() => removeDetectedItem(item.categoryIndex, item.itemIndex)}
                    >
                      <Ionicons name="close" size={18} color={colors.textSecondary} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.detectedEmpty}>
                No detected items selected. Start over to add another photo.
              </Text>
            )}
          </View>
        )}

        {shouldShowMatches ? (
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
              <Text style={styles.sectionTitle}>{hasDonationItems ? 'Recommended Pantries' : 'Nearby Donation Spots'}</Text>
              <Text style={styles.sectionMeta}>{matches.length} nearby</Text>
            </View>

            {matches.map((match, index) => (
              <MatchCard
                key={match.pantry.id}
                match={match}
                badges={getDonationSpotBadgeLabels(match.pantry.id, donationHighlights)}
                index={index}
                onDonateHere={() =>
                  router.push({
                    pathname: '/(tabs)/discovery/[id]',
                    params: {
                      id: String(match.pantry.id),
                      donation: '1',
                      food: donationLabel,
                    },
                  } as never)
                }
              />
            ))}
          </>
        ) : null}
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
    gap: spacing.sm,
    justifyContent: 'space-between',
    paddingTop: spacing.lg,
  },
  headerTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    textTransform: 'uppercase',
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    lineHeight: 34,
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
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    ...shadows.sm,
  },
  resetText: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
  },
  detectedPanel: {
    backgroundColor: '#F7FBFF',
    borderColor: colors.sky,
    borderRadius: radii.lg,
    borderWidth: 2,
    padding: spacing.md,
    ...shadows.md,
  },
  detectedHeader: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  detectedTitleRow: {
    alignItems: 'center',
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: spacing.md,
  },
  detectedIcon: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: '#B7D6FF',
    borderRadius: radii.full,
    borderWidth: 1,
    height: 48,
    justifyContent: 'center',
    overflow: 'hidden',
    width: 48,
  },
  detectedPhoto: {
    height: '100%',
    width: '100%',
  },
  detectedTitleText: {
    flex: 1,
    minWidth: 0,
  },
  detectedTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
  },
  detectedSubtitle: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    lineHeight: 18,
    marginTop: 2,
  },
  detectedCount: {
    alignSelf: 'stretch',
    backgroundColor: colors.surface,
    borderColor: '#B7D6FF',
    borderRadius: radii.full,
    borderWidth: 1,
    color: colors.sky,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    marginTop: spacing.sm,
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    textAlign: 'center',
  },
  detectedList: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  detectedItemRow: {
    alignItems: 'center',
    backgroundColor: colors.surfaceTint,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    minHeight: 58,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  detectedItemText: {
    flex: 1,
    minWidth: 0,
  },
  detectedItemName: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    lineHeight: 20,
  },
  detectedItemCategory: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    marginTop: 2,
    textTransform: 'uppercase',
  },
  removeItemButton: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.borderStrong,
    borderRadius: radii.full,
    borderWidth: 1,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  detectedEmpty: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginTop: spacing.md,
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
    position: 'relative',
    ...shadows.sm,
  },
  matchCardWithBadges: {
    marginTop: spacing.sm,
    paddingTop: spacing.lg,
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
  spotBadgeRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
    left: spacing.md,
    maxWidth: '92%',
    position: 'absolute',
    top: -10,
    zIndex: 2,
  },
  spotBadge: {
    alignItems: 'center',
    borderRadius: radii.full,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
  },
  bestSpotBadge: {
    backgroundColor: colors.primary,
  },
  closestSpotBadge: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.borderStrong,
    borderWidth: 1,
  },
  spotBadgeText: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
  bestSpotBadgeText: {
    color: colors.surface,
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
    flexWrap: 'wrap',
    gap: spacing.xs,
    justifyContent: 'space-between',
    marginTop: spacing.md,
  },
  matchFullness: {
    marginTop: spacing.xs,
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
  hoursPill: {
    alignItems: 'center',
    backgroundColor: colors.surfaceTint,
    borderColor: colors.border,
    borderRadius: radii.full,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 3,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  hoursPillText: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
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
    flex: 1,
    justifyContent: 'center',
    padding: spacing.xl,
  },
  emptyIcon: {
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: radii.full,
    height: 72,
    justifyContent: 'center',
    marginBottom: spacing.md,
    width: 72,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    textAlign: 'center',
  },
  emptyCopy: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  emptyButton: {
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  emptyButtonText: {
    color: colors.surface,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
});
