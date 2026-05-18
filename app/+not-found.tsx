import { View, Text, StyleSheet, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, fontSize, fontWeight } from '../src/theme';

export default function NotFound() {
  const router = useRouter();
  return (
    <View style={styles.container}>
      <Ionicons name="warning-outline" size={48} color={colors.textMuted} />
      <Text style={styles.title}>Page not found</Text>
      <Pressable style={styles.btn} onPress={() => router.replace('/(tabs)/discovery')}>
        <Text style={styles.btnText}>Go to Discovery</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, backgroundColor: colors.background },
  title: { fontSize: fontSize.lg, color: colors.textSecondary, fontWeight: fontWeight.medium },
  btn: { backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  btnText: { color: colors.surface, fontWeight: fontWeight.semibold, fontSize: fontSize.md },
});
