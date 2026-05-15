import { useState, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Pressable,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { usePantries } from '../../../src/hooks/usePantries';
import { useLocation } from '../../../src/hooks/useLocation';
import { useInventory } from '../../../src/hooks/useInventory';
import { getInventoryForPantry } from '../../../src/db/inventory';
import SearchBar from '../../../src/components/SearchBar';
import PantryCard from '../../../src/components/PantryCard';
import MapView from '../../../src/components/MapView';
import { colors, spacing, radii, fontSize, fontWeight, shadows } from '../../../src/theme';
import type { Pantry } from '../../../src/types/pantry';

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

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>Community pantry finder</Text>
          <Text style={styles.title}>Food Near You</Text>
          <Text style={styles.subtitle}>
            {sorted.length} nearby sources with live stock updates
          </Text>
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
          <Pressable
            style={[styles.toggleBtn, styles.addBtn]}
            onPress={() => router.push('/(tabs)/discovery/add' as never)}
          >
            <Ionicons name="add" size={22} color={colors.surface} />
          </Pressable>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <SearchBar value={search} onChangeText={setSearch} />
        <View style={styles.segmented}>
          <Pressable
            style={[styles.segment, viewMode === 'map' && styles.segmentActive]}
            onPress={() => setViewMode('map')}
          >
            <Ionicons
              name="map-outline"
              size={15}
              color={viewMode === 'map' ? colors.surface : colors.textSecondary}
            />
            <Text style={[styles.segmentText, viewMode === 'map' && styles.segmentTextActive]}>Map</Text>
          </Pressable>
          <Pressable
            style={[styles.segment, viewMode === 'list' && styles.segmentActive]}
            onPress={() => setViewMode('list')}
          >
            <Ionicons
              name="list-outline"
              size={15}
              color={viewMode === 'list' ? colors.surface : colors.textSecondary}
            />
            <Text style={[styles.segmentText, viewMode === 'list' && styles.segmentTextActive]}>List</Text>
          </Pressable>
        </View>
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
  addBtn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  searchWrap: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  segmented: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.full,
    flexDirection: 'row',
    padding: 3,
  },
  segment: {
    alignItems: 'center',
    borderRadius: radii.full,
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 1,
  },
  segmentActive: {
    backgroundColor: colors.primary,
  },
  segmentText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  segmentTextActive: {
    color: colors.surface,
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
});
