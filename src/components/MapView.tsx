import RNMapView, { Marker } from 'react-native-maps';
import { StyleSheet } from 'react-native';
import type { Pantry } from '../types/pantry';

interface Props {
  pantries: Pantry[];
  centerLat?: number;
  centerLng?: number;
  onMarkerPress?: (pantry: Pantry) => void;
  style?: object;
}

export default function MapView({ pantries, centerLat = 40.0285, centerLng = -75.1639, onMarkerPress, style }: Props) {
  return (
    <RNMapView
      style={[styles.map, style]}
      initialRegion={{
        latitude: centerLat,
        longitude: centerLng,
        latitudeDelta: 0.15,
        longitudeDelta: 0.15,
      }}
    >
      {pantries.map((p) => (
        <Marker
          key={p.id}
          coordinate={{ latitude: p.lat, longitude: p.lng }}
          title={p.name}
          description={p.address}
          onPress={() => onMarkerPress?.(p)}
        />
      ))}
    </RNMapView>
  );
}

const styles = StyleSheet.create({
  map: {
    flex: 1,
  },
});
