import { View, Text, StyleSheet } from 'react-native';
import { colors, spacing, radii, fontSize } from '../theme';

const CATEGORY_COLORS: Record<string, { bg: string; text: string }> = {
  Grains:        { bg: '#FEF3C7', text: '#92400E' },
  'Canned Goods':{ bg: '#DBEAFE', text: '#1E40AF' },
  Produce:       { bg: '#DCFCE7', text: '#166534' },
  Dairy:         { bg: '#F0F9FF', text: '#0369A1' },
  Protein:       { bg: '#FCE7F3', text: '#9D174D' },
  Snacks:        { bg: '#FFF7ED', text: '#9A3412' },
  'Baby & Kids': { bg: '#F5F3FF', text: '#5B21B6' },
  'Bread & Bakery':{ bg: '#FEF9C3', text: '#713F12' },
  Beverages:     { bg: '#E0F2FE', text: '#0C4A6E' },
  Condiments:    { bg: '#F0FDF4', text: '#14532D' },
  Frozen:        { bg: '#EFF6FF', text: '#1D4ED8' },
  'Prepared Meals':{ bg: '#FDF4FF', text: '#7E22CE' },
};

const DEFAULT_COLORS = { bg: colors.surfaceAlt, text: colors.textSecondary };

interface Props {
  category: string;
  small?: boolean;
}

export default function CategoryBadge({ category, small }: Props) {
  const scheme = CATEGORY_COLORS[category] ?? DEFAULT_COLORS;
  return (
    <View style={[styles.badge, { backgroundColor: scheme.bg }, small && styles.small]}>
      <Text style={[styles.text, { color: scheme.text }, small && styles.smallText]}>
        {category}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
    alignSelf: 'flex-start',
  },
  small: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  text: {
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  smallText: {
    fontSize: fontSize.xs,
  },
});
