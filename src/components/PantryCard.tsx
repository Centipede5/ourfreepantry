import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, radii, fontSize, fontWeight } from '../theme';
import CategoryBadge from './CategoryBadge';
import { useFavoritesStore } from '../store/favoritesStore';
import type { Pantry } from '../types/pantry';
import type { InventoryCategory } from '../types/pantry';

interface Props {
  pantry: Pantry;
  inventory: InventoryCategory[];
  distance?: number;
  onPress: () => void;
}

function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)}m away`;
  return `${km.toFixed(1)}km away`;
}

function timeAgo(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function PantryCard({ pantry, inventory, distance, onPress }: Props) {
  const isFav = useFavoritesStore((s) => s.isFav(pantry.id));
  const toggle = useFavoritesStore((s) => s.toggle);
  const topItems = inventory
    .flatMap((inv) => inv.items)
    .slice(0, 4);
  const categories = inventory.slice(0, 3).map((inv) => inv.category);

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      onPress={onPress}
    >
      <View style={styles.header}>
        <View style={styles.iconBox}>
          <Ionicons name="storefront" size={22} color={colors.primary} />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.name} numberOfLines={1}>{pantry.name}</Text>
          <Text style={styles.address} numberOfLines={1}>{pantry.address}</Text>
        </View>
        {distance !== undefined && (
          <Text style={styles.distance}>{formatDistance(distance)}</Text>
        )}
        <Pressable
          onPress={(e) => { e.stopPropagation?.(); toggle(pantry.id); }}
          hitSlop={8}
          style={styles.heartBtn}
        >
          <Ionicons
            name={isFav ? 'heart' : 'heart-outline'}
            size={20}
            color={isFav ? colors.error : colors.textMuted}
          />
        </Pressable>
      </View>

      {topItems.length > 0 && (
        <Text style={styles.items} numberOfLines={2}>
          {topItems.join(' · ')}
        </Text>
      )}

      <View style={styles.footer}>
        <View style={styles.badges}>
          {categories.map((cat) => (
            <View key={cat} style={styles.badgeWrap}>
              <CategoryBadge category={cat} small />
            </View>
          ))}
        </View>
        <View style={styles.updated}>
          <Ionicons name="time-outline" size={12} color={colors.textMuted} />
          <Text style={styles.updatedText}>{timeAgo(pantry.lastUpdated)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    marginHorizontal: spacing.md,
    marginVertical: spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 3,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: {
    opacity: 0.92,
    transform: [{ scale: 0.99 }],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  headerText: {
    flex: 1,
  },
  name: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  address: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginTop: 2,
  },
  distance: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.primary,
    marginLeft: spacing.sm,
  },
  heartBtn: {
    marginLeft: spacing.xs,
    padding: spacing.xs,
  },
  items: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
    lineHeight: 20,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  badgeWrap: {
    marginRight: spacing.xs,
  },
  updated: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  updatedText: {
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
});
