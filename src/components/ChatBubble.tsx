import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import Markdown from 'react-native-markdown-display';
import { colors, spacing, radii, fontSize, fontWeight } from '../theme';
import type { ChatMessage } from '../types/chat';

interface Props {
  message: ChatMessage;
}

const markdownStyles = {
  body: {
    color: '#FFFFFF',
    fontSize: fontSize.md,
    lineHeight: 22,
  },
  paragraph: {
    marginTop: 0,
    marginBottom: spacing.sm,
  },
  strong: {
    fontWeight: fontWeight.semibold,
    color: '#FFFFFF',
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
    color: '#C4B5FD',
    fontSize: fontSize.md,
    lineHeight: 22,
    marginRight: spacing.xs,
  },
  code_inline: {
    backgroundColor: 'rgba(0,0,0,0.2)',
    borderRadius: radii.sm,
    paddingHorizontal: spacing.xs,
    fontFamily: 'monospace',
    fontSize: fontSize.sm,
    color: '#E9D5FF',
  },
  fence: {
    backgroundColor: 'rgba(0,0,0,0.2)',
    borderRadius: radii.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  code_block: {
    fontFamily: 'monospace',
    fontSize: fontSize.sm,
    color: '#E9D5FF',
  },
  heading1: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    color: '#FFFFFF',
    marginBottom: spacing.sm,
  },
  heading2: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: '#FFFFFF',
    marginBottom: spacing.xs,
  },
  heading3: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: '#FFFFFF',
    marginBottom: spacing.xs,
  },
  hr: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    height: 1,
    marginVertical: spacing.sm,
  },
  blockquote: {
    backgroundColor: 'rgba(0,0,0,0.15)',
    borderLeftWidth: 3,
    borderLeftColor: '#C4B5FD',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginBottom: spacing.sm,
    borderRadius: radii.sm,
  },
  link: {
    color: '#C4B5FD',
    textDecorationLine: 'underline' as const,
  },
};

export default function ChatBubble({ message }: Props) {
  const isUser = message.role === 'user';
  const isThinking = message.role === 'thinking';

  if (isThinking) {
    return (
      <View style={[styles.bubble, styles.assistantBubble, styles.thinkingBubble]}>
        <ActivityIndicator size="small" color={colors.primary} />
        <Text style={styles.thinkingText}>{message.content}</Text>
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
  },
  assistantBubble: {
    backgroundColor: '#7C3AED',
    borderBottomLeftRadius: radii.sm,
  },
  assistantContentBubble: {
    width: '82%',
  },
  thinkingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.md,
    marginVertical: spacing.xs,
    maxWidth: '70%',
  },
  userText: {
    fontSize: fontSize.md,
    lineHeight: 22,
    color: colors.surface,
  },
  thinkingText: { color: colors.textSecondary, fontSize: fontSize.sm },
});
