import { StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, fontWeight, radii, spacing } from '../theme';

interface Props {
  percent: number;
  compact?: boolean;
}

function normalizePercent(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function fullnessColor(percent: number): string {
  if (percent >= 72) return colors.success;
  if (percent >= 38) return colors.warning;
  return colors.error;
}

export default function PantryFullnessMeter({ percent, compact = false }: Props) {
  const normalized = normalizePercent(percent);
  const color = fullnessColor(normalized);

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <View style={styles.topRow}>
        <Text style={[styles.label, compact && styles.labelCompact]}>Pantry fullness</Text>
        <Text style={[styles.percent, { color }, compact && styles.percentCompact]}>
          {normalized}%
        </Text>
      </View>
      <View style={[styles.track, compact && styles.trackCompact]}>
        <View style={[styles.fill, { backgroundColor: color, width: `${normalized}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surfaceTint,
    borderColor: colors.border,
    borderRadius: radii.lg,
    borderWidth: 1,
    marginVertical: spacing.xs,
    padding: spacing.sm,
    width: '100%',
  },
  wrapCompact: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs + 1,
  },
  topRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  label: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  labelCompact: {
    fontSize: fontSize.xs,
  },
  percent: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  percentCompact: {
    fontSize: fontSize.xs,
  },
  track: {
    backgroundColor: colors.border,
    borderRadius: radii.full,
    height: 8,
    overflow: 'hidden',
  },
  trackCompact: {
    height: 6,
  },
  fill: {
    borderRadius: radii.full,
    height: '100%',
  },
});
