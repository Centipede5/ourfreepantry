import { ActivityIndicator, View, Text, StyleSheet } from 'react-native';
import Markdown from 'react-native-markdown-display';
import { colors, spacing, radii, fontSize, fontWeight, shadows } from '../theme';
import type { ChatMessage } from '../types/chat';

interface Props {
  message: ChatMessage;
}

const markdownStyles = {
  body: {
    color: colors.text,
    fontSize: fontSize.md,
    lineHeight: 22,
  },
  paragraph: {
    marginTop: 0,
    marginBottom: spacing.sm,
  },
  strong: {
    fontWeight: fontWeight.semibold,
    color: colors.text,
  },
  em: {
    fontStyle: 'italic' as const,
  },
  bullet_list: {
    marginBottom: spacing.sm,
  },
  ordered_list: {
    marginBottom: spacing.sm,
  },
  list_item: {
    marginBottom: spacing.xs,
  },
  bullet_list_icon: {
    color: colors.plum,
    fontSize: fontSize.md,
    lineHeight: 22,
    marginRight: spacing.xs,
  },
  code_inline: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.xs,
    fontFamily: 'monospace',
    fontSize: fontSize.sm,
    color: colors.plum,
  },
  fence: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  code_block: {
    fontFamily: 'monospace',
    fontSize: fontSize.sm,
    color: colors.plum,
  },
  heading1: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  heading2: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  heading3: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  hr: {
    backgroundColor: colors.border,
    height: 1,
    marginVertical: spacing.sm,
  },
  blockquote: {
    backgroundColor: colors.surfaceAlt,
    borderLeftWidth: 3,
    borderLeftColor: colors.plum,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginBottom: spacing.sm,
    borderRadius: radii.sm,
  },
  link: {
    color: colors.plum,
    textDecorationLine: 'underline' as const,
  },
};

export default function ChatBubble({ message }: Props) {
  const isUser = message.role === 'user';
  const isThinking = message.role === 'thinking';

  if (isThinking) {
    return (
      <View style={[styles.wrap, styles.assistantWrap]}>
        <View style={[styles.bubble, styles.assistantBubble, styles.thinkingBubble]}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.thinkingText}>{message.content}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.wrap, isUser ? styles.userWrap : styles.assistantWrap]}>
      <View style={[
        styles.bubble,
        isUser ? styles.userBubble : styles.assistantBubble,
        !isUser && styles.assistantContentBubble,
      ]}>
        {isUser ? (
          <Text style={styles.userText}>{message.content}</Text>
        ) : (
          <Markdown style={markdownStyles}>{message.content}</Markdown>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginVertical: spacing.xs,
    marginHorizontal: spacing.md,
  },
  userWrap: { alignItems: 'flex-end' },
  assistantWrap: { alignItems: 'flex-start' },
  bubble: {
    maxWidth: '82%',
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  userBubble: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: radii.sm,
    ...shadows.sm,
  },
  assistantBubble: {
    backgroundColor: colors.surface,
    borderBottomLeftRadius: radii.sm,
    borderColor: colors.border,
    borderWidth: 1,
    ...shadows.sm,
  },
  assistantContentBubble: {
    width: '82%',
  },
  userText: {
    fontSize: fontSize.md,
    lineHeight: 22,
    color: colors.surface,
  },
  thinkingBubble: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    maxWidth: '82%',
  },
  thinkingText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    lineHeight: 18,
  },
});
