import { useState } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, radii, fontSize, fontWeight } from '../theme';
import type { ToolCall } from '../types/chat';

const TOOL_LABELS: Record<string, string> = {
  search_items: 'Search Items',
  search_pantries: 'Search Pantries',
  get_inventory: 'Get Inventory',
  plan_meal: 'Plan Meal',
};

interface Props {
  toolCall: ToolCall;
}

export default function ToolCallBubble({ toolCall }: Props) {
  const [expanded, setExpanded] = useState(false);
  const isDone = toolCall.status === 'done';
  const isRunning = toolCall.status === 'running';

  return (
    <View style={styles.container}>
      <Pressable style={styles.header} onPress={() => isDone && setExpanded((e) => !e)}>
        <View style={styles.headerLeft}>
          {isRunning ? (
            <ActivityIndicator size="small" color={colors.toolCallBorder} />
          ) : (
            <Ionicons name="code-slash" size={14} color={colors.toolCallBorder} />
          )}
          <Text style={styles.label}>
            {TOOL_LABELS[toolCall.name] ?? toolCall.name}
          </Text>
          {Object.entries(toolCall.arguments)
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <View key={k} style={styles.argBadge}>
                <Text style={styles.argText}>{v}</Text>
              </View>
            ))}
        </View>
        {isDone && (
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={14}
            color={colors.toolCallBorder}
          />
        )}
      </Pressable>

      {expanded && isDone && toolCall.result !== undefined && (
        <View style={styles.result}>
          <Text style={styles.resultText}>
            {JSON.stringify(toolCall.result, null, 2)}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: spacing.md,
    marginVertical: spacing.xs,
    backgroundColor: colors.toolCall,
    borderRadius: radii.md,
    borderLeftWidth: 3,
    borderLeftColor: colors.toolCallBorder,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.sm + 2,
    gap: spacing.xs,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
    flex: 1,
  },
  label: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    color: colors.toolCallBorder,
  },
  argBadge: {
    backgroundColor: 'rgba(124,58,237,0.15)',
    borderRadius: radii.sm,
    paddingHorizontal: spacing.xs + 2,
    paddingVertical: 2,
  },
  argText: {
    fontSize: fontSize.xs,
    color: colors.toolCallBorder,
    fontWeight: fontWeight.medium,
  },
  result: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(124,58,237,0.2)',
    padding: spacing.sm,
  },
  resultText: {
    fontSize: 11,
    color: colors.text,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  },
});
