import { useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useFavoritesStore } from '../../../src/store/favoritesStore';
import { useInventory } from '../../../src/hooks/useInventory';
import { getPantryById } from '../../../src/db/pantries';
import { useLocation } from '../../../src/hooks/useLocation';
import PantryCard from '../../../src/components/PantryCard';
import { colors, spacing, radii, fontSize, fontWeight, shadows } from '../../../src/theme';
import type { Pantry } from '../../../src/types/pantry';

function FavoritePantryCard({ pantryId, onPress }: { pantryId: string; onPress: () => void }) {
  const [pantry, setPantry] = useState<Pantry | null>(null);
  const { inventory } = useInventory(pantryId);
  const { getDistance } = useLocation();

  useEffect(() => {
    let cancelled = false;
    getPantryById(pantryId)
      .then((row) => {
        if (!cancelled) setPantry(row);
      })
      .catch(() => {
        if (!cancelled) setPantry(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pantryId]);

  if (!pantry) return null;
  return (
    <PantryCard
      pantry={pantry}
      inventory={inventory}
      distance={getDistance(pantry.lat, pantry.lng)}
      onPress={onPress}
    />
  );
}

export default function FavoritesScreen() {
  const router = useRouter();
  const ids = useFavoritesStore((s) => s.ids);
  const favoriteIds = [...ids];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>Saved access points</Text>
          <Text style={styles.title}>Favorites</Text>
          <Text style={styles.subtitle}>{favoriteIds.length} saved pantries</Text>
        </View>
        <View style={styles.headerIcon}>
          <Ionicons name="heart" size={22} color={colors.coral} />
        </View>
      </View>

      <FlatList
        data={favoriteIds}
        keyExtractor={(id) => String(id)}
        renderItem={({ item }) => (
          <FavoritePantryCard
            pantryId={item}
            onPress={() => router.push(`/(tabs)/discovery/${item}` as never)}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="heart-outline" size={48} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>No favorites yet</Text>
            <Text style={styles.emptySubtitle}>
              Tap the heart on any pantry card to save it here.
            </Text>
          </View>
        }
        contentContainerStyle={favoriteIds.length === 0 ? styles.emptyContainer : styles.list}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    textTransform: 'uppercase',
  },
  title: { fontSize: fontSize.xxxl, fontWeight: fontWeight.bold, color: colors.text },
  subtitle: { color: colors.textSecondary, fontSize: fontSize.sm, marginTop: 2 },
  headerIcon: {
    alignItems: 'center',
    backgroundColor: '#FFE8E4',
    borderRadius: radii.full,
    height: 44,
    justifyContent: 'center',
    width: 44,
    ...shadows.sm,
  },
  list: { paddingBottom: 220 },
  emptyContainer: { flexGrow: 1, paddingBottom: 180 },
  empty: {
    alignItems: 'center',
    justifyContent: 'flex-start',
    minHeight: 760,
    margin: spacing.md,
    marginTop: spacing.xl,
    padding: spacing.xl,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    gap: spacing.md,
    ...shadows.md,
  },
  emptyTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.textSecondary,
  },
  emptySubtitle: {
    fontSize: fontSize.md,
    color: colors.textMuted,
    textAlign: 'center',
    paddingHorizontal: spacing.xl,
    lineHeight: 22,
  },
});
