import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, radii, spacing } from '../../src/theme';

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const bottomOffset = Platform.OS === 'android' ? Math.max(insets.bottom, 56) : 0;

  return (
    <Tabs
      initialRouteName="discovery/index"
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#FFFFFF',
        tabBarInactiveTintColor: 'rgba(255,255,255,0.72)',
        tabBarStyle: {
          position: 'absolute',
          bottom: bottomOffset,
          backgroundColor: 'rgba(26, 92, 56, 0.55)',
          borderTopWidth: 0,
          paddingHorizontal: spacing.sm,
          paddingTop: 6,
          paddingBottom: 6,
          height: 62,
        },
        tabBarItemStyle: {
          borderRadius: radii.md,
          minHeight: 48,
          marginHorizontal: 3,
          paddingHorizontal: spacing.xs,
        },
        tabBarActiveBackgroundColor: colors.primary,
        tabBarInactiveBackgroundColor: 'transparent',
        tabBarLabelStyle: {
          fontSize: fontSize.xs,
          fontWeight: '700',
          lineHeight: 14,
        },
      }}
    >
      <Tabs.Screen
        name="chat/index"
        options={{
          tabBarLabel: 'Assistant',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="chatbubble-ellipses" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="discovery/index"
        options={{
          tabBarLabel: 'Discover',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="globe-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen name="discovery/[id]" options={{ href: null }} />
      <Tabs.Screen name="discovery/add" options={{ href: null }} />
      <Tabs.Screen
        name="upload/index"
        options={{
          tabBarLabel: 'Upload',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="share-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="favorites/index"
        options={{
          tabBarLabel: 'Favorites',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="heart" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="account/index"
        options={{
          tabBarLabel: 'Account',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-circle-outline" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
