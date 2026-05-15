import { useState, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Pressable,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { usePantries } from '../../../src/hooks/usePantries';
import { useLocation } from '../../../src/hooks/useLocation';
import { useInventory } from '../../../src/hooks/useInventory';
import { getInventoryForPantry, replaceInventoryForPantry } from '../../../src/db/inventory';
import { updatePantryTimestamp } from '../../../src/db/pantries';
import FoodPhotoAnalysisOverlay, {
  estimateAnalysisDurationMs,
  rememberAnalysisDuration,
} from '../../../src/components/FoodPhotoAnalysisOverlay';
import { analyzeImage } from '../../../src/services/gemma4Mock';
import SearchBar from '../../../src/components/SearchBar';
import PantryCard from '../../../src/components/PantryCard';
import MapView from '../../../src/components/MapView';
import { colors, spacing, radii, fontSize, fontWeight, shadows } from '../../../src/theme';
import type { Pantry } from '../../../src/types/pantry';

const NEAR_PANTRY_THRESHOLD_KM = 0.15;

function PantryCardWithInventory({
  pantry,
  distance,
  onPress,
}: {
  pantry: Pantry;
  distance?: number;
  onPress: () => void;
}) {
  const { inventory } = useInventory(pantry.id);
  return (
    <PantryCard pantry={pantry} inventory={inventory} distance={distance} onPress={onPress} />
  );
}

export default function DiscoveryScreen() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('map');
  const [dismissedPromptIds, setDismissedPromptIds] = useState<Set<number>>(() => new Set());
  const [analysisImageUri, setAnalysisImageUri] = useState<string | null>(null);
  const [analysisEstimateMs, setAnalysisEstimateMs] = useState(() => estimateAnalysisDurationMs());
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const { pantries, loading, invalidate } = usePantries(search);
  const { coords, getDistance } = useLocation();

  useFocusEffect(useCallback(() => { invalidate(); }, []));

  const sorted = useMemo(
    () =>
      pantries
        .map((pantry) => ({
          ...pantry,
          distance: getDistance(pantry.lat, pantry.lng),
        }))
        .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0)),
    [pantries, coords]
  );

  const pantryDetails = useMemo(
    () =>
      sorted.reduce<Record<number, { categories: string[]; distanceKm?: number }>>(
        (details, pantry) => {
          details[pantry.id] = {
            categories: getInventoryForPantry(pantry.id).map((inv) => inv.category),
            distanceKm: pantry.distance,
          };
          return details;
        },
        {}
      ),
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

  function dismissPrompt(pantryId: number) {
    setDismissedPromptIds((current) => {
      const next = new Set(current);
      next.add(pantryId);
      return next;
    });
  }

  async function takeNearbyPantryPhoto(pantry: Pantry) {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow camera access to update pantry photos.');
      return;
    }

    const res = await ImagePicker.launchCameraAsync({ quality: 0.8, base64: true });
    if (res.canceled || !res.assets[0]) return;

    const startedAt = Date.now();
    setAnalysisImageUri(res.assets[0].uri);
    setAnalysisEstimateMs(estimateAnalysisDurationMs());
    setIsAnalyzing(true);
    try {
      const result = await analyzeImage(res.assets[0].uri, res.assets[0].base64 ?? undefined);
      rememberAnalysisDuration(Date.now() - startedAt);
      replaceInventoryForPantry(
        pantry.id,
        result.categories.map((category) => ({
          category: category.name,
          items: category.items,
        }))
      );
      updatePantryTimestamp(pantry.id);
      invalidate();
      dismissPrompt(pantry.id);
      Alert.alert('Pantry updated', 'LiteRT-LM analyzed the photo and refreshed available stock for nearby users.');
    } catch {
      Alert.alert('Analysis failed', 'The model could not analyze this pantry photo. Please try another photo.');
    } finally {
      setIsAnalyzing(false);
      setAnalysisImageUri(null);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      {isAnalyzing && (
        <FoodPhotoAnalysisOverlay imageUri={analysisImageUri} estimatedMs={analysisEstimateMs} />
      )}
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>Community pantry finder</Text>
          <Text style={styles.title}>Find Food</Text>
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
        <SearchBar value={search} onChangeText={setSearch} />
      </View>

      {viewMode === 'list' ? (
        <FlatList
          data={sorted}
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item }) => (
            <PantryCardWithInventory
              pantry={item}
              distance={getDistance(item.lat, item.lng)}
              onPress={() => router.push(`/(tabs)/discovery/${item.id}` as never)}
            />
          )}
          ListEmptyComponent={
            !loading ? (
              <View style={styles.empty}>
                <Ionicons name="leaf-outline" size={40} color={colors.textMuted} />
                <Text style={styles.emptyText}>
                  {search ? 'No pantries match your search.' : 'No pantries found nearby.'}
                </Text>
              </View>
            ) : null
          }
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
        />
      ) : (
        <MapView
          pantries={sorted}
          centerLat={coords.lat}
          centerLng={coords.lng}
          pantryDetails={pantryDetails}
          onMarkerPress={(p) => router.push(`/(tabs)/discovery/${p.id}` as never)}
          style={styles.map}
        />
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
              style={styles.promptSecondary}
              onPress={() => dismissPrompt(nearbyPromptPantry.id)}
            >
              <Text style={styles.promptSecondaryText}>Not Now</Text>
            </Pressable>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  headerText: {
    flex: 1,
    paddingRight: spacing.md,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    letterSpacing: 0,
    marginBottom: 2,
    textTransform: 'uppercase',
  },
  title: {
    fontSize: fontSize.xxxl,
    fontWeight: fontWeight.bold,
    color: colors.text,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    lineHeight: 19,
    marginTop: 3,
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
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  list: {
    paddingBottom: 220,
  },
  map: {
    flex: 1,
  },
  empty: {
    alignItems: 'center',
    paddingTop: spacing.xxl,
    gap: spacing.md,
  },
  emptyText: {
    fontSize: fontSize.md,
    color: colors.textMuted,
    textAlign: 'center',
    paddingHorizontal: spacing.xl,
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
