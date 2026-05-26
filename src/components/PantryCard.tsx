import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, radii, fontSize, fontWeight, shadows } from '../theme';
import CategoryBadge from './CategoryBadge';
import PantryFullnessMeter from './PantryFullnessMeter';
import { useFavoritesStore } from '../store/favoritesStore';
import { pantryHoursLabel } from '../utils/pantryHours';
import type { Pantry } from '../types/pantry';
import type { InventoryCategory } from '../types/pantry';

interface Props {
  pantry: Pantry;
  inventory: InventoryCategory[];
  distance?: number;
  onPress: () => void;
}

function formatDistance(km: number): string {
  const miles = km * 0.621371;
  if (miles < 0.1) return `${Math.round(miles * 5280)} ft away`;
  return `${miles.toFixed(1)} mi away`;
}

function timeAgo(isoString: string): string {
  const timestamp = new Date(isoString).getTime();
  if (!Number.isFinite(timestamp)) return 'recently';
  const diff = Date.now() - timestamp;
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
          <Text style={styles.name} numberOfLines={2}>{pantry.name}</Text>
          <Text style={styles.address} numberOfLines={1}>{pantry.address}</Text>
          {distance !== undefined && (
            <Text style={styles.distance}>{formatDistance(distance)}</Text>
          )}
        </View>
        <Pressable
          onPress={(e) => { e.stopPropagation?.(); void toggle(pantry.id); }}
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
          {topItems.join(' / ')}
        </Text>
      )}

      <PantryFullnessMeter percent={pantry.fullnessPercent} compact />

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
        <View style={styles.updated}>
          <Ionicons name="time-outline" size={12} color={colors.textMuted} />
          <Text style={styles.updatedText}>{pantryHoursLabel(pantry.hoursType)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.md,
    marginHorizontal: spacing.md,
    marginVertical: spacing.sm - 1,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.md,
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
    borderRadius: radii.lg,
    backgroundColor: colors.primarySoft,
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
    marginTop: 3,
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
    paddingLeft: 2,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  badges: {
    flex: 1,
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
    backgroundColor: colors.surfaceTint,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  updatedText: {
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
});
