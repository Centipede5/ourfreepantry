import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import type { Pantry } from '../types/pantry';
import type { MapViewport } from '../types/map';
import { colors, spacing, fontSize, radii } from '../theme';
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDistance(km?: number): string {
  if (km === undefined) return '';
  const miles = km * 0.621371;
  if (miles < 0.1) return `${Math.round(miles * 5280)} ft away`;
  return `${miles.toFixed(1)} mi away`;
}

function buildMapHtml(
  pantries: Pantry[],
  centerLat: number,
  centerLng: number,
  mapCenterLat: number,
  mapCenterLng: number,
  pantryDetails: Record<string, { categories: string[]; distanceKm?: number }>,
  markerColors: Record<string, string>
): string {
  const markersJs = pantries
    .map((p, index) => {
      const name = escapeHtml(p.name);
      const addr = escapeHtml(p.address);
      const details = pantryDetails[p.id];
      const distance = escapeHtml(formatDistance(details?.distanceKm ?? p.distance));
      const hours = escapeHtml(pantryHoursLabel(p.hoursType));
      const fullness = Math.max(0, Math.min(100, Math.round(Number(p.fullnessPercent) || 50)));
      const color = escapeHtml(markerColors[p.id] ?? '#2D7A4F');
      const categories = (details?.categories ?? [])
        .slice(0, 3)
        .map((category) => `<span class="category-pill">${escapeHtml(category)}</span>`)
        .join('');
      const meta = `<div class="popup-meta">${distance ? `<span class="distance">${distance}</span>` : ''}<span class="distance">${hours}</span>${categories}</div>`;
      const fullnessMeter = `<div class="fullness"><div class="fullness-top"><span>Pantry fullness</span><b>${fullness}%</b></div><div class="fullness-track"><div class="fullness-fill" style="width:${fullness}%"></div></div></div>`;
      return `
        const marker${index} = L.marker([${p.lat}, ${p.lng}], { icon: pantryIcon('${color}') })
          .addTo(map)
          .bindPopup('<button class="popup-button" data-pantry-id="${p.id}"><b>${name}</b><br><span class="address">${addr}</span>${meta}${fullnessMeter}</button>');
        marker${index}.on('click', () => selectMarker(marker${index}));
        pantryMarkers.push(marker${index});
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body, #map { height: 100%; width: 100%; }
    .leaflet-popup-content-wrapper {
      border-radius: 10px;
      box-shadow: 0 4px 16px rgba(0,0,0,0.12);
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    }
    .leaflet-popup-tip { display: none; }
    .pantry-marker-shell {
      background: transparent;
      border: 0;
    }
    .pantry-marker {
      background: #2D7A4F;
      align-items: center;
      border: 3px solid #fff;
      border-radius: 50%;
      box-shadow: 0 6px 16px rgba(22,53,40,0.18);
      display: flex;
      height: 34px;
      justify-content: center;
      transition: background 120ms ease, transform 120ms ease;
      width: 34px;
    }
    .pantry-marker.is-selected {
      background: #F59E0B !important;
      transform: scale(1.12);
    }
    .pantry-marker svg {
      display: block;
      height: 17px;
      width: 17px;
    }
    .current-location-marker {
      background: rgba(26,115,232,0.18);
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .current-location-marker::after {
      content: '';
      width: 16px;
      height: 16px;
      background: #1A73E8;
      border: 3px solid #fff;
      border-radius: 50%;
      box-shadow: 0 1px 4px rgba(0,0,0,0.25);
    }
    .popup-button {
      appearance: none;
      background: transparent;
      border: 0;
      color: #1A1D23;
      cursor: pointer;
      display: block;
      font: inherit;
      padding: 0;
      text-align: left;
      width: 100%;
    }
    .popup-button .address {
      color: #6B7280;
      font-size: 12px;
    }
    .popup-meta {
      align-items: center;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
    }
    .distance {
      color: #2D7A4F;
      font-size: 11px;
      font-weight: 700;
    }
    .category-pill {
      background: #E8F5EE;
      border-radius: 999px;
      color: #1A5C38;
      display: inline-block;
      font-size: 11px;
      font-weight: 700;
      padding: 3px 8px;
    }
    .fullness {
      border: 1px solid #DCE5DD;
      border-radius: 10px;
      margin-top: 8px;
      padding: 6px 8px;
    }
    .fullness-top {
      align-items: center;
      color: #53645C;
      display: flex;
      font-size: 11px;
      font-weight: 700;
      justify-content: space-between;
      margin-bottom: 4px;
    }
    .fullness-top b { color: #176B4D; }
    .fullness-track {
      background: #DCE5DD;
      border-radius: 999px;
      height: 6px;
      overflow: hidden;
    }
    .fullness-fill {
      background: #16A34A;
      border-radius: 999px;
      height: 100%;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const map = L.map('map', {
      zoomControl: true,
      attributionControl: false,
    }).setView([${mapCenterLat}, ${mapCenterLng}], 14);
    const pantryMarkers = [];

    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      maxZoom: 19,
    }).addTo(map);

    function pantryIcon(color) {
      return L.divIcon({
        className: 'pantry-marker-shell',
        html: '<div class="pantry-marker" style="background:' + color + '"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M4 10h16M5 10l1.2-5.2A1 1 0 0 1 7.17 4h9.66a1 1 0 0 1 .97.8L19 10M6 10v9h12v-9M9 19v-5h6v5M5 10c0 1.1.9 2 2 2s2-.9 2-2m0 0c0 1.1.9 2 2 2s2-.9 2-2m0 0c0 1.1.9 2 2 2s2-.9 2-2"/></svg></div>',
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        popupAnchor: [0, -17],
      });
    }

    function selectMarker(marker) {
      pantryMarkers.forEach((item) => {
        const element = item.getElement();
        element?.querySelector('.pantry-marker')?.classList.remove('is-selected');
      });
      setTimeout(() => {
        marker.getElement()?.querySelector('.pantry-marker')?.classList.add('is-selected');
      }, 0);
    }

    const currentLocationIcon = L.divIcon({
      className: 'current-location-marker',
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });

    L.marker([${centerLat}, ${centerLng}], { icon: currentLocationIcon, interactive: false }).addTo(map);

    ${markersJs}

    function visibleMarkerCount() {
      const bounds = map.getBounds();
      return pantryMarkers.filter((marker) => bounds.contains(marker.getLatLng())).length;
    }
    function postVisibleCount() {
      window.parent.postMessage({ type: 'pantry-visible-count', count: visibleMarkerCount() }, '*');
    }
    function viewportRadiusKm() {
      const center = map.getCenter();
      const bounds = map.getBounds();
      const corners = [
        bounds.getNorthWest(),
        bounds.getNorthEast(),
        bounds.getSouthWest(),
        bounds.getSouthEast(),
      ];
      const radius = Math.max(...corners.map((corner) => map.distance(center, corner) / 1000));
      return Math.max(25, Math.min(150, radius));
    }
    function postViewport() {
      const center = map.getCenter();
      window.parent.postMessage({
        type: 'pantry-viewport-change',
        viewport: {
          centerLat: center.lat,
          centerLng: center.lng,
          zoom: map.getZoom(),
          radiusKm: viewportRadiusKm(),
        },
      }, '*');
    }
    function postMapState() {
      postVisibleCount();
      postViewport();
    }
    map.on('moveend zoomend', postMapState);
    setTimeout(postMapState, 0);

    map.on('popupopen', (event) => {
      const button = event.popup.getElement().querySelector('.popup-button');
      if (!button) return;
      button.addEventListener('click', () => {
        window.parent.postMessage({
          type: 'pantry-popup-click',
          pantryId: button.dataset.pantryId,
        }, '*');
      });
    });
  </script>
</body>
</html>`;
}

export default function MapView({
  pantries,
  centerLat = 40.0285,
  centerLng = -75.1639,
  mapCenterLat = centerLat,
  mapCenterLng = centerLng,
  pantryDetails = {},
  markerColors = {},
  onMarkerPress,
  onViewportChange,
  style,
}: Props) {
  const [open, setOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(pantries.length);
  const html = buildMapHtml(pantries, centerLat, centerLng, mapCenterLat, mapCenterLng, pantryDetails, markerColors);

  useEffect(() => {
    setVisibleCount(pantries.length);
  }, [pantries.length]);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.data?.type === 'pantry-visible-count') {
        setVisibleCount(Number(event.data.count) || 0);
        return;
      }
      if (event.data?.type === 'pantry-viewport-change') {
        const viewport = event.data.viewport;
        if (
          Number.isFinite(viewport?.centerLat) &&
          Number.isFinite(viewport?.centerLng) &&
          Number.isFinite(viewport?.zoom) &&
          Number.isFinite(viewport?.radiusKm)
        ) {
          onViewportChange?.(viewport);
        }
        return;
      }
      if (event.data?.type !== 'pantry-popup-click') return;
      const pantryId = String(event.data.pantryId);
      const pantry = pantries.find((p) => p.id === pantryId);
      if (pantry) onMarkerPress?.(pantry);
    }

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onMarkerPress, onViewportChange, pantries]);

  return (
    <View style={[styles.container, style]}>
      {/* @ts-ignore – srcDoc is valid on web iframes */}
      <iframe
        srcDoc={html}
        style={{ width: '100%', height: '100%', border: 0 }}
        title="Pantry map"
      />

      <View style={styles.overlay}>
        <Pressable style={styles.badge} onPress={() => setOpen(o => !o)}>
          <Text style={styles.badgeText}>
            {visibleCount} in view {open ? '▲' : '▼'}
          </Text>
        </Pressable>

        {open && (
          <View style={styles.dropdown}>
            <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
              {pantries.map((p, i) => (
                <Pressable
                  key={p.id}
                  style={({ pressed }) => [styles.item, i < pantries.length - 1 && styles.itemBorder, pressed && styles.itemPressed]}
                  onPress={() => { setOpen(false); onMarkerPress?.(p); }}
                >
                  <Text style={styles.itemName} numberOfLines={1}>{p.name}</Text>
                  <Text style={styles.itemAddr} numberOfLines={1}>{p.address}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
    backgroundColor: colors.surfaceAlt,
  },
  overlay: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
    alignItems: 'flex-end',
  },
  badge: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 999,
    boxShadow: '0 2px 6px rgba(0,0,0,0.15)',
  },
  badgeText: {
    fontSize: fontSize.sm,
    color: colors.primary,
    fontWeight: '600',
  },
  dropdown: {
    marginTop: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    width: 240,
    maxHeight: 280,
    boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
    overflow: 'hidden',
  },
  scroll: {
    flexGrow: 0,
  },
  item: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  itemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  itemName: {
    fontSize: fontSize.sm,
    fontWeight: '600',
    color: colors.text,
  },
  itemAddr: {
    fontSize: fontSize.xs,
    color: colors.textMuted,
    marginTop: 2,
  },
  itemPressed: {
    backgroundColor: 'rgba(26, 92, 56, 0.12)',
  },
});
