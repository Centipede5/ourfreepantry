import { View, Text, StyleSheet } from 'react-native';
import { colors, spacing, radii, fontSize } from '../theme';

const CATEGORY_COLORS: Record<string, { bg: string; text: string }> = {
  Grains: { bg: '#FFF1C2', text: '#815C00' },
  'Canned Goods': { bg: '#DDEBFF', text: '#1C4E8E' },
  Produce: { bg: '#DDF7E9', text: '#11603D' },
  Dairy: { bg: '#E4F5FF', text: '#0F6684' },
  Protein: { bg: '#FFE3EC', text: '#96324B' },
  Snacks: { bg: '#FFEBD9', text: '#8D3D17' },
  'Baby & Kids': { bg: '#EFE7FF', text: '#5A2CB5' },
  'Bread & Bakery': { bg: '#FFF7BF', text: '#73530A' },
  Beverages: { bg: '#DFF4FF', text: '#0C5E7C' },
  Condiments: { bg: '#EAF8DF', text: '#2E5D19' },
  Frozen: { bg: '#E5F0FF', text: '#255BC0' },
  'Prepared Meals': { bg: '#F8E7FF', text: '#7A2AA5' },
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
    borderWidth: 1,
    borderColor: 'rgba(24,35,31,0.06)',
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
