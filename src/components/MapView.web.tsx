import { useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import type { Pantry } from '../types/pantry';
import { colors, spacing, fontSize, radii } from '../theme';

interface Props {
  pantries: Pantry[];
  centerLat?: number;
  centerLng?: number;
  onMarkerPress?: (pantry: Pantry) => void;
  style?: object;
}

function buildMapHtml(pantries: Pantry[], centerLat: number, centerLng: number): string {
  const markersJs = pantries
    .map((p) => {
      const name = p.name.replace(/'/g, "\\'");
      const addr = p.address.replace(/'/g, "\\'");
      return `
        L.marker([${p.lat}, ${p.lng}], { icon: pantryIcon })
          .addTo(map)
          .bindPopup('<b>${name}</b><br><span style="color:#6B7280;font-size:12px">${addr}</span>');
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
    .pantry-marker {
      background: #2D7A4F;
      border: 2.5px solid #fff;
      border-radius: 50%;
      box-shadow: 0 2px 6px rgba(0,0,0,0.3);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const map = L.map('map', {
      zoomControl: true,
      attributionControl: false,
    }).setView([${centerLat}, ${centerLng}], 14);

    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      maxZoom: 19,
    }).addTo(map);

    const pantryIcon = L.divIcon({
      className: 'pantry-marker',
      iconSize: [14, 14],
      iconAnchor: [7, 7],
      popupAnchor: [0, -10],
    });

    ${markersJs}
  </script>
</body>
</html>`;
}

export default function MapView({
  pantries,
  centerLat = 40.0285,
  centerLng = -75.1639,
  onMarkerPress,
  style,
}: Props) {
  const [open, setOpen] = useState(false);
  const html = buildMapHtml(pantries, centerLat, centerLng);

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
            {pantries.length} pantries near you {open ? '▲' : '▼'}
          </Text>
        </Pressable>

        {open && (
          <View style={styles.dropdown}>
            <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
              {pantries.map((p, i) => (
                <Pressable
                  key={p.id}
                  style={({ hovered }) => [styles.item, i < pantries.length - 1 && styles.itemBorder, hovered && styles.itemHovered]}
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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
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
  itemHovered: {
    backgroundColor: 'rgba(26, 92, 56, 0.12)',
  },
});
