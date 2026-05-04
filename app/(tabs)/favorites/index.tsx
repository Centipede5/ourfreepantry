import {
  View,
  Text,
  FlatList,
  StyleSheet,
  SafeAreaView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useFavoritesStore } from '../../../src/store/favoritesStore';
import { useInventory } from '../../../src/hooks/useInventory';
import { getPantryById } from '../../../src/db/pantries';
import { useLocation } from '../../../src/hooks/useLocation';
import PantryCard from '../../../src/components/PantryCard';
import { colors, spacing, fontSize, fontWeight } from '../../../src/theme';
import type { Pantry } from '../../../src/types/pantry';

function FavoritePantryCard({ pantryId, onPress }: { pantryId: number; onPress: () => void }) {
  const pantry = getPantryById(pantryId) as Pantry | null;
  const { inventory } = useInventory(pantryId);
  const { getDistance } = useLocation();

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
        <Text style={styles.title}>Favorites</Text>
        <Ionicons name="heart" size={24} color={colors.error} />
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
    paddingTop: Platform.OS === 'android' ? spacing.xl : spacing.md,
    paddingBottom: spacing.sm,
  },
  title: { fontSize: fontSize.xxl, fontWeight: fontWeight.bold, color: colors.text },
  list: { paddingBottom: spacing.xl },
  emptyContainer: { flex: 1 },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.xxl * 2,
    gap: spacing.md,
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
