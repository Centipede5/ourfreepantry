import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, radii, shadows, spacing } from '../../src/theme';

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const bottomInset = Platform.OS === 'android' ? Math.max(insets.bottom, 8) : Math.max(insets.bottom, 8);

  return (
    <Tabs
      initialRouteName="donate/index"
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: {
          position: 'absolute',
          left: spacing.md,
          right: spacing.md,
          bottom: Platform.OS === 'android' ? 8 : 0,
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
          overflow: 'hidden',
          minHeight: 48,
          marginHorizontal: 2,
          paddingHorizontal: spacing.xs,
        },
        tabBarActiveBackgroundColor: colors.primaryLight,
        tabBarInactiveBackgroundColor: 'transparent',
        tabBarLabelStyle: {
          fontSize: fontSize.xs,
          fontWeight: '700',
          lineHeight: 14,
        },
      }}
    >
      <Tabs.Screen
        name="donate/index"
        options={{
          tabBarLabel: ({ color }) => (
            <Text style={[styles.tabLabel, { color }]}>Donate Food</Text>
          ),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="basket-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen name="donate/recommendations" options={{ href: null }} />
      <Tabs.Screen name="donate/complete-photo" options={{ href: null }} />
      <Tabs.Screen name="donate/thanks" options={{ href: null }} />
      <Tabs.Screen
        name="discovery/index"
        options={{
          tabBarLabel: ({ color }) => (
            <Text style={[styles.tabLabel, { color }]}>Find Food</Text>
          ),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="map-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="chat/index"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen name="discovery/[id]" options={{ href: null }} />
      <Tabs.Screen name="discovery/add" options={{ href: null }} />
      <Tabs.Screen
        name="upload/index"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="favorites/index"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="account/index"
        options={{
          tabBarLabel: ({ color }) => (
            <Text style={[styles.tabLabel, { color }]}>Account</Text>
          ),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-circle-outline" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabLabel: {
    fontSize: fontSize.xs,
    fontWeight: '700',
    lineHeight: 13,
    textAlign: 'center',
  },
});
