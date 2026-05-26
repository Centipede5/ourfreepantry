import { useEffect, useState, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  ActivityIndicator,
  StyleSheet,
  Pressable,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback } from 'react';
import { FoodAssistantChat } from '../chat';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { usePantries } from '../../../src/hooks/usePantries';
import { useLocation } from '../../../src/hooks/useLocation';
import { replaceInventoryForPantry } from '../../../src/db/inventory';
import { saveModelScanLog } from '../../../src/db/modelScanLogs';
import { updatePantryTimestamp } from '../../../src/db/pantries';
import { savePantryPhoto } from '../../../src/db/photos';
import { chooseDirectionsAppForPantry } from '../../../src/utils/directions';
import { pantryHoursLabel } from '../../../src/utils/pantryHours';
import FoodPhotoAnalysisOverlay, {
  estimateAnalysisDurationMs,
  rememberAnalysisDuration,
} from '../../../src/components/FoodPhotoAnalysisOverlay';
import { analyzeImage } from '../../../src/services/gemma4Mock';
import SearchBar from '../../../src/components/SearchBar';
import MapView from '../../../src/components/MapView';
import PantryFullnessMeter from '../../../src/components/PantryFullnessMeter';
import { useFavoritesStore } from '../../../src/store/favoritesStore';
import { colors, spacing, radii, fontSize, fontWeight, shadows } from '../../../src/theme';
import type { MapViewport } from '../../../src/types/map';
import type { Pantry } from '../../../src/types/pantry';
import { cachedDataLabel } from '../../../src/utils/cacheStatus';
import {
  getDiscoveryPantryQueryOptions,
  isActivePantry,
  type DiscoveryPantryFilterMode,
} from '../../../src/utils/discoveryPantrySearch';
import {
  trackPantryClicked,
  trackPantryDirectionsClicked,
  trackPantryListScrolledBottom,
  trackPantrySearchChanged,
} from '../../../src/analytics/pantryEvents';

const NEAR_PANTRY_THRESHOLD_KM = 0.15;
const DISCOVERY_RADIUS_KM = 50;
const DISCOVERY_RESULT_LIMIT = 120;
const DISCOVERY_MAP_RESULT_LIMIT = 250;
const MAP_VIEWPORT_DEBOUNCE_MS = 500;

type PantryFilterMode = DiscoveryPantryFilterMode;

function formatDistance(km?: number): string {
  if (km === undefined) return 'Nearby';
  const miles = km * 0.621371;
  if (miles < 0.1) return `${Math.round(miles * 5280)} ft`;
  return `${miles.toFixed(1)} mi`;
}

function timeAgo(isoString: string): string {
  const timestamp = new Date(isoString).getTime();
  if (!Number.isFinite(timestamp)) return 'recently';
  const diff = Date.now() - timestamp;
  const mins = Math.max(0, Math.floor(diff / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function PantryDiscoveryCard({
  pantry,
  onPress,
}: {
  pantry: Pantry;
  onPress: () => void;
}) {
  const isFav = useFavoritesStore((state) => state.isFav(pantry.id));
  const toggle = useFavoritesStore((state) => state.toggle);
  const topCategories = (Array.isArray(pantry.inventoryPreview) ? pantry.inventoryPreview : []).slice(0, 2);

  return (
    <Pressable style={({ pressed }) => [styles.discoveryCard, pressed && styles.cardPressed]} onPress={onPress}>
      <View style={styles.cardHeader}>
        <View style={styles.pantryIcon}>
          <Ionicons name="storefront-outline" size={22} color={colors.primary} />
        </View>
        <View style={styles.cardTitleBlock}>
          <Text style={styles.discoveryName} numberOfLines={2}>{pantry.name}</Text>
          <Text style={styles.discoveryAddress} numberOfLines={1}>{pantry.address}</Text>
        </View>
        <Pressable
          hitSlop={8}
          style={styles.favoriteBtn}
          onPress={(event) => {
            event.stopPropagation?.();
            void toggle(pantry.id);
          }}
        >
          <Ionicons name={isFav ? 'heart' : 'heart-outline'} size={23} color={isFav ? colors.error : colors.primary} />
        </Pressable>
      </View>

      <View style={styles.cardMetaRow}>
        <View style={styles.metaItem}>
          <Ionicons name="location-outline" size={15} color={colors.primary} />
          <Text style={styles.metaText}>{formatDistance(pantry.distance)}</Text>
        </View>
        <View style={styles.metaItem}>
          <Ionicons name="time-outline" size={15} color={colors.primary} />
          <Text style={styles.metaText}>Updated {timeAgo(pantry.lastUpdated)}</Text>
        </View>
        <View style={styles.metaItem}>
          <Ionicons name="time-outline" size={15} color={colors.primary} />
          <Text style={styles.metaText}>{pantryHoursLabel(pantry.hoursType)}</Text>
        </View>
      </View>

      <PantryFullnessMeter percent={pantry.fullnessPercent} compact />

      {topCategories.length > 0 && (
        <View style={styles.categoryRow}>
          {topCategories.map((category) => (
            <View key={category} style={styles.categoryTag}>
              <Text style={styles.categoryTagText} numberOfLines={1}>{category}</Text>
            </View>
          ))}
        </View>
      )}

      <View style={styles.cardActions}>
        <Pressable
          style={styles.directionsBtn}
          onPress={(event) => {
            event.stopPropagation?.();
            void trackPantryDirectionsClicked(pantry, 'discovery_card');
            void chooseDirectionsAppForPantry(pantry);
          }}
        >
          <Ionicons name="navigate" size={16} color={colors.surface} />
          <Text style={styles.directionsText}>Directions</Text>
        </Pressable>
        <Pressable style={styles.detailsBtn} onPress={onPress}>
          <Ionicons name="information-circle-outline" size={16} color={colors.primary} />
          <Text style={styles.detailsText}>Details</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

export default function DiscoveryScreen() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [topTab, setTopTab] = useState<'find' | 'filter'>('find');
  const [pantryFilterMode, setPantryFilterMode] = useState<PantryFilterMode>('all');
  const [dismissedPromptIds, setDismissedPromptIds] = useState<Set<string>>(() => new Set());
  const [analysisImageUri, setAnalysisImageUri] = useState<string | null>(null);
  const [analysisEstimateMs, setAnalysisEstimateMs] = useState(() => estimateAnalysisDurationMs());
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const trackedListBottomRef = useRef(false);
  const { coords, getDistance, loading: locationLoading } = useLocation();
  const userViewport = useMemo<MapViewport>(
    () => ({
      centerLat: coords.lat,
      centerLng: coords.lng,
      zoom: 12,
      radiusKm: DISCOVERY_RADIUS_KM,
    }),
    [coords]
  );
  const [mapViewport, setMapViewport] = useState<MapViewport>(userViewport);
  const [debouncedMapViewport, setDebouncedMapViewport] = useState<MapViewport>(userViewport);
  const searchActive = search.trim().length > 0;
  const useGlobalActiveSearch = pantryFilterMode === 'active';
  const useMapViewport = viewMode === 'map' && !searchActive && !useGlobalActiveSearch;

  useEffect(() => {
    if (viewMode === 'map') return;
    setMapViewport(userViewport);
    setDebouncedMapViewport(userViewport);
  }, [userViewport, viewMode]);

  useEffect(() => {
    if (!useMapViewport) return;
    const handle = setTimeout(() => {
      setDebouncedMapViewport(mapViewport);
    }, MAP_VIEWPORT_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [mapViewport, useMapViewport]);

  useEffect(() => {
    trackedListBottomRef.current = false;
  }, [pantryFilterMode, search, viewMode]);

  useEffect(() => {
    const trimmed = search.trim();
    if (!trimmed) return;
    const handle = setTimeout(() => {
      void trackPantrySearchChanged(trimmed);
    }, 600);
    return () => clearTimeout(handle);
  }, [search]);

  const pantryQueryOptions = {
    ...getDiscoveryPantryQueryOptions({
      pantryFilterMode,
      useMapViewport,
      coords,
      debouncedMapViewport,
      discoveryRadiusKm: DISCOVERY_RADIUS_KM,
      discoveryResultLimit: DISCOVERY_RESULT_LIMIT,
      discoveryMapResultLimit: DISCOVERY_MAP_RESULT_LIMIT,
    }),
    enabled: !locationLoading,
  };

  const { pantries, loading, error, invalidate, isCacheFallback, cachedAt, isDistanceFallback } = usePantries(search, pantryQueryOptions);
  const pantryListLoading = locationLoading || loading;

  useFocusEffect(
    useCallback(() => {
      invalidate();
    }, [invalidate])
  );

  function openFindFoodSection() {
    setTopTab('find');
    invalidate();
  }

  function openPantryDetails(pantry: Pantry, source: 'discovery_list' | 'discovery_map') {
    void trackPantryClicked(pantry, source);
    router.push(`/(tabs)/discovery/${pantry.id}` as never);
  }

  const onMapViewportChange = useCallback((viewport: MapViewport) => {
    if (search.trim()) return;
    setMapViewport((current) => {
      const unchanged =
        Math.abs(current.centerLat - viewport.centerLat) < 0.0001 &&
        Math.abs(current.centerLng - viewport.centerLng) < 0.0001 &&
        current.zoom === viewport.zoom &&
        Math.abs(current.radiusKm - viewport.radiusKm) < 0.5;
      return unchanged ? current : viewport;
    });
  }, [search]);

  const filteredPantries = useMemo(
    () => (pantryFilterMode === 'active' ? pantries.filter(isActivePantry) : pantries),
    [pantries, pantryFilterMode]
  );

  const sorted = useMemo(
    () =>
      filteredPantries
        .map((pantry) => ({
          ...pantry,
          distance: getDistance(pantry.lat, pantry.lng),
        }))
        .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0)),
    [filteredPantries, coords]
  );

  const pantryDetails = useMemo(
    () =>
      sorted.reduce<Record<string, { categories: string[]; distanceKm?: number }>>((details, pantry) => {
        details[pantry.id] = {
          categories: Array.isArray(pantry.inventoryCategories) ? pantry.inventoryCategories : [],
          distanceKm: pantry.distance,
        };
        return details;
      }, {}),
    [sorted]
  );

  const nearbyPromptPantry = useMemo(() => {
    return sorted.find(
      (pantry) =>
        pantry.distance !== undefined &&
        pantry.distance <= NEAR_PANTRY_THRESHOLD_KM &&
        !dismissedPromptIds.has(pantry.id)
    ) ?? null;
  }, [dismissedPromptIds, sorted]);

  function dismissPrompt(pantryId: string) {
    setDismissedPromptIds((current) => {
      const next = new Set(current);
      next.add(pantryId);
      return next;
    });
  }

  async function analyzeNearbyPantryPhoto(
    pantry: Pantry,
    imageUri: string,
    kind: 'take' | 'upload',
    base64?: string | null
  ) {
    const startedAt = Date.now();
    setAnalysisImageUri(imageUri);
    setAnalysisEstimateMs(estimateAnalysisDurationMs());
    setIsAnalyzing(true);
    try {
      const result = await analyzeImage(imageUri, base64 ?? undefined);
      await saveModelScanLog({
        mode: 'inventory',
        kind,
        result,
        sourceScreen: 'discovery_list',
        pantryId: pantry.id,
        pantryName: pantry.name,
      }).catch((error) => {
        console.warn('Failed to save model scan log', error);
      });
      rememberAnalysisDuration(Date.now() - startedAt);
      const photo = await savePantryPhoto({
        pantryId: pantry.id,
        imageUri,
        mode: 'inventory',
        fullnessPercent: result.fullnessPercent,
        analysis: result,
      });
      await replaceInventoryForPantry(
        pantry.id,
        result.categories.map((category) => ({
          category: category.name,
          items: category.items,
        })),
        photo.id
      );
      await updatePantryTimestamp(pantry.id, result.fullnessPercent);
      invalidate();
      dismissPrompt(pantry.id);
      Alert.alert('Pantry updated', 'The model analyzed the photo and refreshed available stock for nearby users.');
    } catch {
      Alert.alert('Analysis failed', 'The model could not analyze this pantry photo. Please try another photo.');
    } finally {
      setIsAnalyzing(false);
      setAnalysisImageUri(null);
    }
  }

  async function takeNearbyPantryPhoto(pantry: Pantry) {
    if (Platform.OS === 'web') {
      await uploadNearbyPantryPhoto(pantry);
      return;
    }

    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow camera access to update pantry photos.');
      return;
    }

    const res = await ImagePicker.launchCameraAsync({ quality: 0.8, base64: true });
    if (res.canceled || !res.assets[0]) return;
    await analyzeNearbyPantryPhoto(pantry, res.assets[0].uri, 'take', res.assets[0].base64);
  }

  async function uploadNearbyPantryPhoto(pantry: Pantry) {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow photo access to update pantry photos.');
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.8, base64: true, mediaTypes: ['images'] });
    if (res.canceled || !res.assets[0]) return;
    await analyzeNearbyPantryPhoto(pantry, res.assets[0].uri, 'upload', res.assets[0].base64);
  }

  return (
    <SafeAreaView style={styles.safe}>
      {isAnalyzing && (
        <FoodPhotoAnalysisOverlay imageUri={analysisImageUri} estimatedMs={analysisEstimateMs} />
      )}
      <View style={styles.topTabs}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: topTab === 'find' }}
          style={[styles.topTab, topTab === 'find' && styles.topTabActive]}
          onPress={openFindFoodSection}
        >
          <Text style={[styles.topTabText, topTab === 'find' && styles.topTabTextActive]}>Find Food</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: topTab === 'filter' }}
          style={[styles.topTab, topTab === 'filter' && styles.topTabActive]}
          onPress={() => setTopTab('filter')}
        >
          <Text style={[styles.topTabText, topTab === 'filter' && styles.topTabTextActive]}>Food Assistant</Text>
        </Pressable>
      </View>

      {topTab === 'filter' ? (
        <FoodAssistantChat />
      ) : (
        <>
      <View style={styles.header}>
        <View style={styles.headerMain}>
          <View style={styles.locationRow}>
            <View style={styles.locationIcon}>
              <Ionicons name="location-outline" size={18} color={colors.primary} />
            </View>
            <Text style={styles.locationText} numberOfLines={1}>
              {locationLoading ? 'Finding your location' : 'Near your location'}
            </Text>
            <Ionicons name="chevron-down" size={17} color={colors.textSecondary} />
          </View>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1}>Find Food</Text>
            <View style={styles.pantryFilterToggle}>
              {(['all', 'active'] as const).map((mode) => {
                const selected = pantryFilterMode === mode;
                return (
                  <Pressable
                    key={mode}
                    accessibilityRole="button"
                    accessibilityLabel={mode === 'all' ? 'All pantries' : 'Active pantries'}
                    accessibilityState={{ selected }}
                    style={[styles.pantryFilterOption, selected && styles.pantryFilterOptionActive]}
                    onPress={() => setPantryFilterMode(mode)}
                  >
                    <Text
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                      numberOfLines={1}
                      style={[styles.pantryFilterText, selected && styles.pantryFilterTextActive]}
                    >
                      {mode === 'all' ? 'All Pantries' : 'Active Pantries'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
        <View style={styles.headerButtons}>
          <Pressable
            style={styles.toggleBtn}
            onPress={() => setViewMode(viewMode === 'list' ? 'map' : 'list')}
          >
            <Ionicons
              name={viewMode === 'list' ? 'map-outline' : 'list-outline'}
              size={20}
              color={colors.primary}
            />
          </Pressable>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="Search by food, pantry, or address"
        />
      </View>

      {isCacheFallback && (
        <Text style={styles.cacheNotice}>{cachedDataLabel(cachedAt)}</Text>
      )}

      {isDistanceFallback && !searchActive && (
        <Text style={styles.cacheNotice}>Showing the closest pantries we could find.</Text>
      )}

      {viewMode === 'list' ? (
        <FlatList
          data={sorted}
          keyExtractor={(pantry) => pantry.id}
          renderItem={({ item: pantry }) => (
            <PantryDiscoveryCard
              pantry={pantry}
              onPress={() => openPantryDetails(pantry, 'discovery_list')}
            />
          )}
          contentContainerStyle={styles.feed}
          showsVerticalScrollIndicator={false}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          ListHeaderComponent={
            <View style={styles.feedSectionHeader}>
              <Text style={styles.feedTitle}>
                {pantryFilterMode === 'active' ? 'Active pantries' : 'Nearby pantries'}
              </Text>
              <Pressable onPress={() => setViewMode('map')}>
                <Text style={styles.seeMapText}>Map</Text>
              </Pressable>
            </View>
          }
          ListEmptyComponent={
            pantryListLoading ? (
              <View style={styles.listLoading}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={styles.listLoadingText}>
                  {locationLoading ? 'Finding your location...' : 'Loading pantries...'}
                </Text>
              </View>
            ) : error ? (
              <View style={styles.empty}>
                <Ionicons name="cloud-offline-outline" size={40} color={colors.textMuted} />
                <Text style={styles.emptyText}>
                  Could not load pantries. Check your connection and try again.
                </Text>
                <Pressable style={styles.retryBtn} onPress={invalidate}>
                  <Ionicons name="refresh" size={16} color={colors.surface} />
                  <Text style={styles.retryText}>Retry</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.empty}>
                <Ionicons name="leaf-outline" size={40} color={colors.textMuted} />
                <Text style={styles.emptyText}>
                  {pantryFilterMode === 'active'
                    ? search
                      ? 'No active pantries match your search.'
                      : isDistanceFallback
                        ? 'No active pantries nearby. Showing the closest active pantries we could find.'
                        : 'No active pantries found.'
                    : search
                      ? 'No pantries match your search.'
                      : isDistanceFallback
                        ? 'Showing the closest pantries we could find.'
                        : 'No pantries found nearby.'}
                </Text>
              </View>
            )
          }
          onEndReached={() => {
            if (trackedListBottomRef.current || sorted.length === 0) return;
            trackedListBottomRef.current = true;
            void trackPantryListScrolledBottom(sorted.length, 'discovery_list');
          }}
          onEndReachedThreshold={0.7}
        />
      ) : (
        <View style={styles.mapWrap}>
          <MapView
            pantries={sorted}
            centerLat={coords.lat}
            centerLng={coords.lng}
            mapCenterLat={useMapViewport ? debouncedMapViewport.centerLat : coords.lat}
            mapCenterLng={useMapViewport ? debouncedMapViewport.centerLng : coords.lng}
            pantryDetails={pantryDetails}
            onViewportChange={onMapViewportChange}
            onMarkerPress={(p) => openPantryDetails(p, 'discovery_map')}
            style={styles.map}
          />
          {pantryListLoading && (
            <View style={styles.mapLoadingBadge}>
              <Text style={styles.mapLoadingText}>
                {locationLoading ? 'Finding your location...' : 'Updating map...'}
              </Text>
            </View>
          )}
        </View>
      )}

      {nearbyPromptPantry && (
        <View style={styles.nearbyPrompt}>
          <View style={styles.promptIcon}>
            <Ionicons name="camera" size={22} color={colors.primary} />
          </View>
          <View style={styles.promptText}>
            <Text style={styles.promptTitle}>Before you leave</Text>
            <Text style={styles.promptBody}>
              Snap a quick pantry photo to help others know what&apos;s available.
            </Text>
            <Text style={styles.promptPantry} numberOfLines={1}>
              {nearbyPromptPantry.name}
            </Text>
          </View>
          <View style={styles.promptActions}>
            <Pressable
              style={styles.promptPrimary}
              onPress={() => takeNearbyPantryPhoto(nearbyPromptPantry)}
            >
              <Text style={styles.promptPrimaryText}>Take Photo</Text>
            </Pressable>
            <Pressable
              style={styles.promptUpload}
              onPress={() => uploadNearbyPantryPhoto(nearbyPromptPantry)}
            >
              <Text style={styles.promptUploadText}>Upload Photo</Text>
            </Pressable>
            <Pressable
              style={styles.promptSecondary}
              onPress={() => dismissPrompt(nearbyPromptPantry.id)}
            >
              <Text style={styles.promptSecondaryText}>Not Now</Text>
            </Pressable>
          </View>
        </View>
      )}
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topTabs: {
    flexDirection: 'row',
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
  },
  topTab: {
    alignItems: 'center',
    borderBottomColor: 'transparent',
    borderBottomWidth: 3,
    flex: 1,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  topTabActive: {
    borderBottomColor: colors.primary,
  },
  topTabText: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  topTabTextActive: {
    color: colors.primary,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  headerMain: {
    flex: 1,
    paddingRight: spacing.md,
  },
  locationRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  locationIcon: {
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: radii.full,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  locationText: {
    color: colors.textSecondary,
    flexShrink: 1,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xxxl,
    fontWeight: fontWeight.bold,
    flexShrink: 0,
  },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    minWidth: 0,
  },
  pantryFilterToggle: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.full,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    maxWidth: 190,
    minWidth: 0,
    padding: 2,
  },
  pantryFilterOption: {
    alignItems: 'center',
    borderRadius: radii.full,
    flex: 1,
    justifyContent: 'center',
    minHeight: 30,
    minWidth: 0,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
  },
  pantryFilterOptionActive: {
    backgroundColor: colors.primary,
  },
  pantryFilterText: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
  pantryFilterTextActive: {
    color: colors.surface,
  },
  headerButtons: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  toggleBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  searchWrap: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  cacheNotice: {
    color: colors.warning,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    paddingBottom: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  map: {
    flex: 1,
  },
  mapWrap: {
    flex: 1,
  },
  mapLoadingBadge: {
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    position: 'absolute',
    top: spacing.md,
    ...shadows.sm,
  },
  mapLoadingText: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
  feed: {
    paddingBottom: 132,
    paddingHorizontal: spacing.md,
  },
  feedSectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    marginTop: spacing.sm,
  },
  feedTitle: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
  },
  listLoading: {
    alignItems: 'center',
    gap: spacing.md,
    justifyContent: 'center',
    minHeight: 260,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xxl,
  },
  listLoadingText: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    textAlign: 'center',
  },
  seeMapText: {
    color: colors.primary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    textDecorationLine: 'underline',
  },
  discoveryCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.sm,
    borderWidth: 1,
    marginBottom: spacing.sm,
    padding: spacing.md,
    ...shadows.sm,
  },
  cardPressed: {
    opacity: 0.94,
  },
  cardHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  pantryIcon: {
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: radii.sm,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  cardTitleBlock: {
    flex: 1,
    minWidth: 0,
  },
  discoveryName: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    lineHeight: 22,
  },
  discoveryAddress: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    lineHeight: 18,
    marginTop: 2,
  },
  favoriteBtn: {
    alignItems: 'center',
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  cardMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  metaItem: {
    alignItems: 'center',
    backgroundColor: colors.surfaceTint,
    borderColor: colors.border,
    borderRadius: radii.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 3,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
  },
  metaText: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
  },
  categoryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  categoryTag: {
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: radii.sm,
    maxWidth: '48%',
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
  },
  categoryTagText: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
  cardActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  directionsBtn: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.sm,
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
  detailsBtn: {
    alignItems: 'center',
    backgroundColor: colors.surfaceTint,
    borderColor: colors.borderStrong,
    borderRadius: radii.sm,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    paddingVertical: spacing.sm + 2,
  },
  detailsText: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  empty: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
    gap: spacing.md,
  },
  emptyText: {
    fontSize: fontSize.md,
    color: colors.textMuted,
    textAlign: 'center',
    paddingHorizontal: spacing.xl,
  },
  retryBtn: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.sm,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
  },
  retryText: {
    color: colors.surface,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  nearbyPrompt: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    bottom: 94,
    flexDirection: 'row',
    gap: spacing.sm,
    left: spacing.md,
    padding: spacing.md,
    position: 'absolute',
    right: spacing.md,
    ...shadows.lg,
  },
  promptIcon: {
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: radii.full,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  promptText: {
    flex: 1,
  },
  promptTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  promptBody: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
    lineHeight: 16,
    marginTop: 2,
  },
  promptPantry: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    marginTop: 3,
  },
  promptActions: {
    gap: spacing.xs,
  },
  promptPrimary: {
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  promptPrimaryText: {
    color: colors.surface,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
  promptUpload: {
    alignItems: 'center',
    backgroundColor: colors.surfaceTint,
    borderColor: colors.borderStrong,
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  promptUploadText: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
  promptSecondary: {
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  promptSecondaryText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
  },
});
