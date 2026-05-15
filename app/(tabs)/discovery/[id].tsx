import { useState } from 'react';
import {
  Alert,
  View,
  Text,
  FlatList,
  StyleSheet,
  Pressable,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { getPantryById, updatePantryTimestamp } from '../../../src/db/pantries';
import { replaceInventoryForPantry } from '../../../src/db/inventory';
import { useInventory } from '../../../src/hooks/useInventory';
import { useLocation } from '../../../src/hooks/useLocation';
import CategoryBadge from '../../../src/components/CategoryBadge';
import FoodPhotoAnalysisOverlay, {
  estimateAnalysisDurationMs,
  rememberAnalysisDuration,
} from '../../../src/components/FoodPhotoAnalysisOverlay';
import { analyzeImage } from '../../../src/services/gemma4Mock';
import { chooseDirectionsAppForPantry } from '../../../src/utils/directions';
import { colors, spacing, radii, fontSize, fontWeight, shadows } from '../../../src/theme';
import type { InventoryCategory } from '../../../src/types/pantry';

function timeAgo(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `Updated ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Updated ${hrs}h ago`;
  return `Updated ${Math.floor(hrs / 24)}d ago`;
}

function InventorySection({ inv }: { inv: InventoryCategory }) {
  const [expanded, setExpanded] = useState(true);
  return (
    <Pressable onPress={() => setExpanded((e) => !e)} style={styles.section}>
      <View style={styles.sectionHeader}>
        <CategoryBadge category={inv.category} />
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={colors.textMuted}
        />
      </View>
      {expanded && (
        <View style={styles.itemList}>
          {inv.items.map((item) => (
            <View key={item} style={styles.itemRow}>
              <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
              <Text style={styles.itemText}>{item}</Text>
            </View>
          ))}
        </View>
      )}
    </Pressable>
  );
}

export default function PantryDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [analysisImageUri, setAnalysisImageUri] = useState<string | null>(null);
  const [analysisEstimateMs, setAnalysisEstimateMs] = useState(() => estimateAnalysisDurationMs());
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const pantry = getPantryById(Number(id));
  const { inventory, invalidate } = useInventory(Number(id));
  const { getDistance } = useLocation();

  if (!pantry) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.error}>Pantry not found.</Text>
      </SafeAreaView>
    );
  }

  const distance = getDistance(pantry.lat, pantry.lng);

  function openDirections() {
    void chooseDirectionsAppForPantry(pantry!);
  }

  async function analyzeAndSavePantryPhoto(imageUri: string, base64?: string | null) {
    if (!pantry) return;
    const startedAt = Date.now();
    setAnalysisImageUri(imageUri);
    setAnalysisEstimateMs(estimateAnalysisDurationMs());
    setIsAnalyzing(true);
    try {
      const result = await analyzeImage(imageUri, base64 ?? undefined);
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
      Alert.alert('Pantry updated', 'The model analyzed the photo and refreshed the available stock list.');
    } catch {
      Alert.alert('Analysis failed', 'The model could not analyze this pantry photo. Please try another photo.');
    } finally {
      setIsAnalyzing(false);
      setAnalysisImageUri(null);
    }
  }

  async function takePantryPhoto() {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow camera access to upload pantry photos.');
      return;
    }

    const res = await ImagePicker.launchCameraAsync({ quality: 0.8, base64: true });
    if (!res.canceled && res.assets[0]) {
      await analyzeAndSavePantryPhoto(res.assets[0].uri, res.assets[0].base64);
    }
  }

  async function choosePantryPhoto() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow photo access to upload pantry photos.');
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      base64: true,
    });
    if (!res.canceled && res.assets[0]) {
      await analyzeAndSavePantryPhoto(res.assets[0].uri, res.assets[0].base64);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      {isAnalyzing && (
        <FoodPhotoAnalysisOverlay imageUri={analysisImageUri} estimatedMs={analysisEstimateMs} />
      )}
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.heroCard}>
          <View style={styles.heroIcon}>
            <Ionicons name="storefront" size={36} color={colors.primary} />
          </View>
          <Text style={styles.heroName}>{pantry.name}</Text>
          <Text style={styles.heroAddress}>{pantry.address}</Text>
          {pantry.description ? (
            <Text style={styles.heroDesc}>{pantry.description}</Text>
          ) : null}
          <View style={styles.metaRow}>
            <View style={styles.metaItem}>
              <Ionicons name="navigate-outline" size={14} color={colors.textMuted} />
              <Text style={styles.metaText}>
                {distance < 1
                  ? `${Math.round(distance * 1000)}m away`
                  : `${distance.toFixed(1)}km away`}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <Ionicons name="time-outline" size={14} color={colors.textMuted} />
              <Text style={styles.metaText}>{timeAgo(pantry.lastUpdated)}</Text>
            </View>
          </View>
          <Pressable style={styles.directionsBtn} onPress={openDirections}>
            <Ionicons name="navigate" size={16} color={colors.surface} />
            <Text style={styles.directionsBtnText}>Directions</Text>
          </Pressable>
          <View style={styles.photoActions}>
            <Pressable style={styles.photoBtn} onPress={takePantryPhoto}>
              <Ionicons name="camera" size={16} color={colors.primary} />
              <Text style={styles.photoBtnText}>Take Photo</Text>
            </Pressable>
            <Pressable style={styles.photoBtn} onPress={choosePantryPhoto}>
              <Ionicons name="images-outline" size={16} color={colors.primary} />
              <Text style={styles.photoBtnText}>Upload Photo</Text>
            </Pressable>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Available Stock</Text>
        {inventory.length === 0 ? (
          <Text style={styles.noStock}>No inventory recorded yet.</Text>
        ) : (
          inventory.map((inv) => <InventorySection key={inv.id} inv={inv} />)
        )}
        <View style={{ height: 220 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  topBar: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: colors.border,
    borderWidth: 1,
    ...shadows.sm,
  },
  heroCard: {
    backgroundColor: colors.surface,
    marginHorizontal: spacing.md,
    borderRadius: radii.xl,
    padding: spacing.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
    ...shadows.md,
  },
  heroIcon: {
    width: 72,
    height: 72,
    borderRadius: radii.xl,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  heroName: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    color: colors.text,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  heroAddress: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  heroDesc: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.md,
    lineHeight: 20,
  },
  metaRow: {
    flexDirection: 'row',
    gap: spacing.lg,
    marginBottom: spacing.md,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  metaText: {
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  directionsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    gap: spacing.xs,
    ...shadows.sm,
  },
  directionsBtnText: {
    color: colors.surface,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  photoActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
    width: '100%',
  },
  photoBtn: {
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
    borderRadius: radii.full,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  photoBtnText: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  sectionTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.text,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  section: {
    backgroundColor: colors.surface,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  itemList: {
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  itemText: {
    flex: 1,
    fontSize: fontSize.md,
    color: colors.text,
    lineHeight: 22,
  },
  error: {
    fontSize: fontSize.md,
    color: colors.error,
    padding: spacing.md,
  },
  noStock: {
    fontSize: fontSize.md,
    color: colors.textMuted,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
});
