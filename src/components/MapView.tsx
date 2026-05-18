import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  LayoutChangeEvent,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Pantry } from '../types/pantry';
import type { MapViewport } from '../types/map';
import { colors, fontSize, radii, shadows, spacing } from '../theme';
import PantryFullnessMeter from './PantryFullnessMeter';
import { pantryHoursLabel } from '../utils/pantryHours';

interface Props {
  pantries: Pantry[];
  centerLat?: number;
  centerLng?: number;
  mapCenterLat?: number;
  mapCenterLng?: number;
  pantryDetails?: Record<string, { categories: string[]; distanceKm?: number }>;
  markerColors?: Record<string, string>;
  onMarkerPress?: (pantry: Pantry) => void;
  onViewportChange?: (viewport: MapViewport) => void;
  style?: object;
}

interface Point {
  x: number;
  y: number;
}

interface MapCenter {
  lat: number;
  lng: number;
}

const TILE_SIZE = 256;
const MIN_ZOOM = 6;
const MAX_ZOOM = 15;
const MIN_VIEWPORT_RADIUS_KM = 25;
const MAX_VIEWPORT_RADIUS_KM = 150;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function wrapTileX(x: number, zoom: number): number {
  const tileCount = 2 ** zoom;
  return ((x % tileCount) + tileCount) % tileCount;
}

function project(lat: number, lng: number, zoom: number): Point {
  const scale = TILE_SIZE * 2 ** zoom;
  const sinLat = Math.sin((clamp(lat, -85.05112878, 85.05112878) * Math.PI) / 180);

  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale,
  };
}

function unproject(point: Point, zoom: number): MapCenter {
  const scale = TILE_SIZE * 2 ** zoom;
  const lng = (point.x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * point.y) / scale;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(n));

  return { lat, lng };
}

function getTileUrl(x: number, y: number, zoom: number): string {
  const subdomains = ['a', 'b', 'c', 'd'];
  const subdomain = subdomains[Math.abs(x + y) % subdomains.length];
  return `https://${subdomain}.basemaps.cartocdn.com/rastertiles/voyager/${zoom}/${x}/${y}.png`;
}

function formatDistance(km?: number): string | null {
  if (km === undefined) return null;
  const miles = km * 0.621371;
  if (miles < 0.1) return `${Math.round(miles * 5280)} ft away`;
  return `${miles.toFixed(1)} mi away`;
}

function distanceKm(fromLat: number, fromLng: number, toLat: number, toLng: number): number {
  const radiusKm = 6371;
  const dLat = ((toLat - fromLat) * Math.PI) / 180;
  const dLng = ((toLng - fromLng) * Math.PI) / 180;
  const startLat = (fromLat * Math.PI) / 180;
  const endLat = (toLat * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(startLat) * Math.cos(endLat) * Math.sin(dLng / 2) ** 2;
  return radiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function MapView({
  pantries,
  centerLat = 40.0285,
  centerLng = -75.1639,
  mapCenterLat,
  mapCenterLng,
  pantryDetails = {},
  markerColors = {},
  onMarkerPress,
  onViewportChange,
  style,
}: Props) {
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(12);
  const [center, setCenter] = useState<MapCenter>({
    lat: mapCenterLat ?? centerLat,
    lng: mapCenterLng ?? centerLng,
  });
  const [selected, setSelected] = useState<Pantry | null>(null);
  const [drag, setDrag] = useState<Point>({ x: 0, y: 0 });
  const centerRef = useRef(center);
  const zoomRef = useRef(zoom);
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);

  function viewportRadiusKm(nextCenter: MapCenter, nextZoom: number, size = layout): number {
    if (!size.width || !size.height) return 50;

    const centerPoint = project(nextCenter.lat, nextCenter.lng, nextZoom);
    const corners = [
      { x: centerPoint.x - size.width / 2, y: centerPoint.y - size.height / 2 },
      { x: centerPoint.x + size.width / 2, y: centerPoint.y - size.height / 2 },
      { x: centerPoint.x - size.width / 2, y: centerPoint.y + size.height / 2 },
      { x: centerPoint.x + size.width / 2, y: centerPoint.y + size.height / 2 },
    ].map((point) => unproject(point, nextZoom));

    const radius = Math.max(
      ...corners.map((corner) => distanceKm(nextCenter.lat, nextCenter.lng, corner.lat, corner.lng))
    );
    return clamp(radius, MIN_VIEWPORT_RADIUS_KM, MAX_VIEWPORT_RADIUS_KM);
  }

  function emitViewport(nextCenter = centerRef.current, nextZoom = zoomRef.current, size = layout) {
    onViewportChange?.({
      centerLat: nextCenter.lat,
      centerLng: nextCenter.lng,
      zoom: nextZoom,
      radiusKm: viewportRadiusKm(nextCenter, nextZoom, size),
    });
  }

  useEffect(() => {
    const nextCenter = { lat: mapCenterLat ?? centerLat, lng: mapCenterLng ?? centerLng };
    setCenter(nextCenter);
    centerRef.current = nextCenter;
    emitViewport(nextCenter, zoomRef.current);
  }, [centerLat, centerLng, mapCenterLat, mapCenterLng]);

  useEffect(() => {
    centerRef.current = center;
  }, [center]);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (event) => event.nativeEvent.touches.length >= 2,
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) > 6 || Math.abs(gesture.dy) > 6,
        onPanResponderGrant: (event) => {
          const touches = event.nativeEvent.touches;
          if (touches.length >= 2) {
            const [a, b] = touches;
            pinchRef.current = {
              distance: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY),
              zoom: zoomRef.current,
            };
          }
        },
        onPanResponderMove: (event, gesture) => {
          const touches = event.nativeEvent.touches;
          if (touches.length >= 2) {
            const [a, b] = touches;
            const currentDistance = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
            if (!pinchRef.current) {
              pinchRef.current = { distance: currentDistance, zoom: zoomRef.current };
              return;
            }

            const scale = currentDistance / Math.max(pinchRef.current.distance, 1);
            const nextZoom = clamp(
              Math.round(pinchRef.current.zoom + Math.log2(scale)),
              MIN_ZOOM,
              MAX_ZOOM
            );
            zoomRef.current = nextZoom;
            setSelected(null);
            setDrag({ x: 0, y: 0 });
            setZoom(nextZoom);
            return;
          }

          setDrag({ x: gesture.dx, y: gesture.dy });
        },
        onPanResponderRelease: (_, gesture) => {
          const hadPinch = pinchRef.current !== null;
          pinchRef.current = null;
          if (Math.abs(gesture.dx) < 1 && Math.abs(gesture.dy) < 1) {
            if (hadPinch) emitViewport(centerRef.current, zoomRef.current);
            return;
          }

          const currentCenter = project(
            centerRef.current.lat,
            centerRef.current.lng,
            zoomRef.current
          );
          const nextCenter = unproject(
            {
              x: currentCenter.x - gesture.dx,
              y: currentCenter.y - gesture.dy,
            },
            zoomRef.current
          );

          setSelected(null);
          setDrag({ x: 0, y: 0 });
          centerRef.current = nextCenter;
          setCenter(nextCenter);
          emitViewport(nextCenter, zoomRef.current);
        },
        onPanResponderTerminate: () => {
          pinchRef.current = null;
          setDrag({ x: 0, y: 0 });
        },
      }),
    [layout, onViewportChange]
  );

  const viewport = useMemo(() => {
    const centerPoint = project(center.lat, center.lng, zoom);
    return {
      left: centerPoint.x - layout.width / 2 - drag.x,
      top: centerPoint.y - layout.height / 2 - drag.y,
    };
  }, [center, drag, layout.height, layout.width, zoom]);

  const tiles = useMemo(() => {
    if (!layout.width || !layout.height) return [];

    const tileCount = 2 ** zoom;
    const startX = Math.floor(viewport.left / TILE_SIZE);
    const endX = Math.floor((viewport.left + layout.width) / TILE_SIZE);
    const startY = Math.floor(viewport.top / TILE_SIZE);
    const endY = Math.floor((viewport.top + layout.height) / TILE_SIZE);
    const result: { key: string; x: number; y: number; left: number; top: number; url: string }[] = [];

    for (let x = startX; x <= endX; x += 1) {
      for (let y = startY; y <= endY; y += 1) {
        if (y < 0 || y >= tileCount) continue;
        const wrappedX = wrapTileX(x, zoom);
        result.push({
          key: `${zoom}-${wrappedX}-${y}-${x}`,
          x: wrappedX,
          y,
          left: x * TILE_SIZE - viewport.left,
          top: y * TILE_SIZE - viewport.top,
          url: getTileUrl(wrappedX, y, zoom),
        });
      }
    }

    return result;
  }, [layout.height, layout.width, viewport.left, viewport.top, zoom]);

  const visiblePantries = useMemo(() => {
    if (!layout.width || !layout.height) return [];

    return pantries.filter((pantry) => {
      const point = project(pantry.lat, pantry.lng, zoom);
      const left = point.x - viewport.left;
      const top = point.y - viewport.top;
      return left >= -40 && left <= layout.width + 40 && top >= -40 && top <= layout.height + 40;
    });
  }, [layout.height, layout.width, pantries, viewport.left, viewport.top, zoom]);

  function onLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    const nextLayout = { width, height };
    setLayout(nextLayout);
    emitViewport(centerRef.current, zoomRef.current, nextLayout);
  }

  function changeZoom(delta: number) {
    const nextZoom = clamp(zoomRef.current + delta, MIN_ZOOM, MAX_ZOOM);
    zoomRef.current = nextZoom;
    setZoom(nextZoom);
    setSelected(null);
    emitViewport(centerRef.current, nextZoom);
  }

  function recenter() {
    const nextCenter = { lat: centerLat, lng: centerLng };
    centerRef.current = nextCenter;
    zoomRef.current = 12;
    setCenter(nextCenter);
    setZoom(12);
    setSelected(null);
    emitViewport(nextCenter, 12);
  }

  const userPoint = layout.width && layout.height ? project(centerLat, centerLng, zoom) : null;
  const userLeft = userPoint ? userPoint.x - viewport.left : 0;
  const userTop = userPoint ? userPoint.y - viewport.top : 0;
  const userVisible =
    !!userPoint &&
    userLeft >= -40 &&
    userLeft <= layout.width + 40 &&
    userTop >= -40 &&
    userTop <= layout.height + 40;
  const selectedDetails = selected ? pantryDetails[selected.id] : undefined;
  const selectedDistance = formatDistance(selectedDetails?.distanceKm ?? selected?.distance);

  return (
    <View
      style={[styles.container, style]}
      onLayout={onLayout}
    >
      <View
        style={styles.mapLayer}
        {...panResponder.panHandlers}
      >
        {tiles.map((tile) => (
          <Image
            key={tile.key}
            source={{ uri: tile.url }}
            style={[styles.tile, { left: tile.left, top: tile.top }]}
          />
        ))}

        {pantries.map((pantry) => {
          if (!layout.width || !layout.height) return null;

          const point = project(pantry.lat, pantry.lng, zoom);
          const left = point.x - viewport.left;
          const top = point.y - viewport.top;
          const isVisible =
            left >= -40 && left <= layout.width + 40 && top >= -40 && top <= layout.height + 40;

          if (!isVisible) return null;

          return (
            <Pressable
              key={pantry.id}
              accessibilityRole="button"
              accessibilityLabel={`Open ${pantry.name}`}
              onPress={() => setSelected(pantry)}
              style={[
                styles.marker,
                markerColors[pantry.id] ? { backgroundColor: markerColors[pantry.id] } : null,
                { left, top },
                selected?.id === pantry.id && styles.markerSelected,
              ]}
            >
              <Ionicons name="storefront" size={14} color={colors.surface} />
            </Pressable>
          );
        })}

        {userVisible && (
          <View accessibilityElementsHidden style={[styles.locationRing, { left: userLeft, top: userTop }]}>
            <View style={styles.locationDot} />
          </View>
        )}
      </View>

      <View style={styles.countBadge}>
        <Text style={styles.countText}>{visiblePantries.length} in view</Text>
      </View>

      <View style={styles.zoomControls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zoom in"
          style={styles.zoomButton}
          onPress={() => changeZoom(1)}
        >
          <Ionicons name="add" size={20} color={colors.primary} />
        </Pressable>
        <View style={styles.zoomDivider} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zoom out"
          style={styles.zoomButton}
          onPress={() => changeZoom(-1)}
        >
          <Ionicons name="remove" size={20} color={colors.primary} />
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Recenter map"
        style={styles.recenterButton}
        onPress={recenter}
      >
        <Ionicons name="locate" size={18} color={colors.primary} />
      </Pressable>

      {selected && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`View ${selected.name}`}
          style={styles.popup}
          onPress={() => onMarkerPress?.(selected)}
        >
          <View style={styles.popupText}>
            <Text style={styles.popupTitle} numberOfLines={1}>
              {selected.name}
            </Text>
            <Text style={styles.popupAddress} numberOfLines={1}>
              {selected.address}
            </Text>
            <View style={styles.popupMetaRow}>
              {selectedDistance && (
                <View style={styles.popupMetaItem}>
                  <Ionicons name="navigate-outline" size={13} color={colors.primary} />
                  <Text style={styles.popupMetaText}>{selectedDistance}</Text>
                </View>
              )}
              {selectedDetails?.categories?.slice(0, 3).map((category) => (
                <View key={category} style={styles.popupCategoryPill}>
                  <Text style={styles.popupCategoryText} numberOfLines={1}>
                    {category}
                  </Text>
                </View>
              ))}
              <View style={styles.popupMetaItem}>
                <Ionicons name="time-outline" size={13} color={colors.primary} />
                <Text style={styles.popupMetaText}>{pantryHoursLabel(selected.hoursType)}</Text>
              </View>
            </View>
            <PantryFullnessMeter percent={selected.fullnessPercent} compact />
          </View>
          <Ionicons name="chevron-forward" size={22} color={colors.primary} />
        </Pressable>
      )}

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#DDE9E2',
    overflow: 'hidden',
  },
  tile: {
    position: 'absolute',
    width: TILE_SIZE,
    height: TILE_SIZE,
  },
  mapLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  marker: {
    position: 'absolute',
    width: 34,
    height: 34,
    marginLeft: -17,
    marginTop: -17,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.md,
  },
  markerSelected: {
    backgroundColor: colors.accent,
    transform: [{ scale: 1.12 }],
  },
  locationRing: {
    position: 'absolute',
    width: 36,
    height: 36,
    marginLeft: -18,
    marginTop: -18,
    borderRadius: radii.full,
    backgroundColor: 'rgba(31, 111, 235, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
  locationDot: {
    width: 16,
    height: 16,
    borderRadius: radii.full,
    backgroundColor: '#1A73E8',
    borderWidth: 3,
    borderColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.24,
    shadowRadius: 3,
    elevation: 4,
  },
  countBadge: {
    position: 'absolute',
    zIndex: 5,
    top: spacing.md,
    right: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  countText: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  zoomControls: {
    position: 'absolute',
    zIndex: 5,
    left: spacing.md,
    top: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  zoomButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomDivider: {
    height: 1,
    backgroundColor: colors.border,
  },
  recenterButton: {
    position: 'absolute',
    zIndex: 5,
    left: spacing.md,
    top: spacing.md + 92,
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
  popup: {
    position: 'absolute',
    zIndex: 20,
    left: spacing.md,
    right: spacing.md,
    bottom: 84,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.lg,
  },
  popupText: {
    flex: 1,
  },
  popupTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  popupAddress: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    marginTop: 2,
  },
  popupMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  popupMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginRight: spacing.xs,
  },
  popupMetaText: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  popupCategoryPill: {
    maxWidth: 112,
    backgroundColor: colors.primaryLight,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  popupCategoryText: {
    color: colors.primaryDark,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
});
