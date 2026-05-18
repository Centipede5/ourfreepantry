import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, radii, fontSize, fontWeight } from '../theme';
import type { ToolCall } from '../types/chat';

const TOOL_LABELS: Record<string, string> = {
  search_items: 'Search items',
  search_pantries: 'Search pantries',
  get_inventory: 'Get inventory',
  plan_meal: 'Plan meal',
};

interface Props {
  toolCall: ToolCall;
}

export default function ToolCallBubble({ toolCall }: Props) {
  const isDone = toolCall.status === 'done';
  const isRunning = toolCall.status === 'running';

  return (
    <View style={styles.container}>
      {isRunning ? (
        <ActivityIndicator size="small" color={colors.toolCallBorder} />
      ) : (
        <Ionicons name={isDone ? 'checkmark-circle' : 'code-slash'} size={15} color={colors.toolCallBorder} />
      )}
      <Text style={styles.label}>
        {isRunning ? 'Calling ' : 'Called '}
        <Text style={styles.toolName}>{TOOL_LABELS[toolCall.name] ?? toolCall.name}</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.toolCall,
    borderColor: colors.toolCallBorder,
    borderRadius: radii.full,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs + 2,
    marginHorizontal: spacing.md,
    marginVertical: spacing.xs,
    maxWidth: '82%',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
  },
  label: {
    color: colors.toolCallBorder,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    lineHeight: 18,
  },
  toolName: {
    fontWeight: fontWeight.bold,
  },
});
