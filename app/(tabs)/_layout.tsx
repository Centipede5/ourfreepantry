import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, radii, shadows, spacing } from '../../src/theme';

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const bottomInset = Platform.OS === 'android' ? Math.max(insets.bottom, 8) : Math.max(insets.bottom, 8);

  return (
    <Tabs
      initialRouteName="discovery/index"
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: {
          marginHorizontal: spacing.md,
          marginBottom: Platform.OS === 'android' ? 8 : 0,
          backgroundColor: colors.surface,
          borderTopWidth: 0,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radii.xl,
          paddingHorizontal: spacing.sm,
          paddingTop: 7,
          paddingBottom: bottomInset,
          height: 60 + bottomInset,
          ...shadows.lg,
        },
        tabBarItemStyle: {
          borderRadius: radii.lg,
          minHeight: 48,
          marginHorizontal: 2,
          paddingHorizontal: spacing.xs,
        },
        tabBarActiveBackgroundColor: 'transparent',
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
