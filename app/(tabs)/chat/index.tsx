import { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  FlatList,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LLM_PROVIDER } from '../../../src/services/llmConfig';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useChatStore } from '../../../src/store/chatStore';
import { sendMessage } from '../../../src/services/aiChatMock';
import ChatBubble from '../../../src/components/ChatBubble';
import ToolCallBubble from '../../../src/components/ToolCallBubble';
import { useLocation } from '../../../src/hooks/useLocation';
import { colors, spacing, radii, fontSize, fontWeight, shadows } from '../../../src/theme';
import type { ChatMessage } from '../../../src/types/chat';

const SUGGESTIONS = [
  'Find rice near me',
  'Plan me a meal for tonight',
  'Where can I get milk?',
  'What pantries are nearby?',
];

export default function ChatScreen() {
  const [input, setInput] = useState('');
  const { messages, isThinking, appendMessage, updateMessage, setThinking, clearMessages } = useChatStore();
  const { coords } = useLocation();
  const tabBarHeight = useBottomTabBarHeight();
  const listRef = useRef<FlatList>(null);

  async function submit(text?: string) {
    const userText = (text ?? input).trim();
    if (!userText || isThinking) return;
    setInput('');

    const userMsg: ChatMessage = {
      id: Math.random().toString(36).slice(2),
      role: 'user',
      content: userText,
      timestamp: Date.now(),
    };
    appendMessage(userMsg);
    setThinking(true);

    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);

    try {
      await sendMessage(userText, messages, coords.lat, coords.lng, {
        onThinking: (msg) => {
          appendMessage(msg);
          setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
        },
        onToolStart: (msg) => {
          appendMessage(msg);
          setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
        },
        onToolDone: (msgId, result) => {
          const current = useChatStore.getState().messages.find((m) => m.id === msgId);
          if (current?.toolCalls) {
            updateMessage(msgId, {
              toolCalls: current.toolCalls.map((tc) => ({ ...tc, result, status: 'done' as const })),
            });
          }
        },
        onReplyStart: (msg) => {
          appendMessage(msg);
          setThinking(false);
          setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
        },
        onReplyChunk: (msgId, content) => {
          updateMessage(msgId, { content });
          setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
        },
        onReply: (msg) => {
          appendMessage(msg);
          setThinking(false);
          setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
        },
      });
    } catch (error) {
      appendMessage({
        id: Math.random().toString(36).slice(2),
        role: 'assistant',
        content: error instanceof Error ? error.message : 'The on-device model failed to respond.',
        timestamp: Date.now(),
      });
      setThinking(false);
    }
  }

  function renderItem({ item }: { item: ChatMessage }) {
    if (item.toolCalls && item.toolCalls.length > 0) {
      return (
        <View>
          {item.toolCalls.map((tc) => (
            <ToolCallBubble key={tc.id} toolCall={tc} />
          ))}
        </View>
      );
    }
    return <ChatBubble message={item} />;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>Smart pantry guide</Text>
            <Text style={styles.title}>Food Assistant</Text>
            <Text style={styles.subtitle}>
              {LLM_PROVIDER === 'litert'
                ? 'Powered by Gemma4 E2B via LiteRT-LM'
                : 'Powered by Gemma4 via Google API'}
            </Text>
        </View>
        {messages.length > 0 && (
          <Pressable onPress={clearMessages} style={styles.clearBtn}>
            <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
          </Pressable>
        )}
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        {messages.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <Ionicons name="sparkles" size={48} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>Ask about food near you</Text>
            <Text style={styles.emptySubtitle}>
              I can help you find specific foods, discover pantries, or plan a meal with what's available.
            </Text>
            <View style={styles.suggestions}>
              {SUGGESTIONS.map((s) => (
                <Pressable key={s} style={styles.suggestion} onPress={() => submit(s)}>
                  <Text style={styles.suggestionText}>{s}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages.filter((m) => m.role !== 'thinking' || isThinking)}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={styles.messageList}
            showsVerticalScrollIndicator={false}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          />
        )}

        <View style={[styles.inputRow, { paddingBottom: tabBarHeight + spacing.sm }]}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder="Ask about food near you..."
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={500}
            returnKeyType="send"
            onSubmitEditing={() => submit()}
          />
          <Pressable
            style={[styles.sendBtn, (!input.trim() || isThinking) && styles.sendBtnDisabled]}
            onPress={() => submit()}
            disabled={!input.trim() || isThinking}
          >
            <Ionicons name="send" size={18} color={colors.surface} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    textTransform: 'uppercase',
  },
  title: { fontSize: fontSize.xxxl, fontWeight: fontWeight.bold, color: colors.text },
  subtitle: { fontSize: fontSize.xs, color: colors.textMuted, marginTop: 2 },
  clearBtn: {
    width: 36, height: 36, borderRadius: radii.full,
    backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center',
    borderColor: colors.border, borderWidth: 1, ...shadows.sm,
  },
  messageList: { paddingVertical: spacing.sm, paddingBottom: spacing.md },

  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  emptyIcon: {
    width: 104, height: 104, borderRadius: radii.xl,
    backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center',
    marginBottom: spacing.lg,
    ...shadows.md,
  },
  emptyTitle: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.text, marginBottom: spacing.sm },
  emptySubtitle: {
    fontSize: fontSize.md, color: colors.textSecondary, textAlign: 'center',
    lineHeight: 22, marginBottom: spacing.lg,
  },
  suggestions: { width: '100%', gap: spacing.sm },
  suggestion: {
    backgroundColor: colors.surface, borderRadius: radii.lg,
    paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.md,
    borderWidth: 1, borderColor: colors.border,
    ...shadows.sm,
  },
  suggestionText: { fontSize: fontSize.md, color: colors.primary, fontWeight: fontWeight.medium },

  inputRow: {
    flexDirection: 'row', alignItems: 'flex-end',
    paddingHorizontal: spacing.md, paddingTop: spacing.sm,
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderTopWidth: 1, borderTopColor: colors.border,
    gap: spacing.sm,
  },
  input: {
    flex: 1, backgroundColor: colors.surfaceTint,
    borderRadius: radii.lg, paddingHorizontal: spacing.md,
    paddingVertical: Platform.OS === 'ios' ? spacing.sm + 2 : spacing.sm,
    fontSize: fontSize.md, color: colors.text,
    maxHeight: 100, borderWidth: 1, borderColor: colors.border,
  },
  sendBtn: {
    width: 44, height: 44, borderRadius: radii.full,
    backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
    ...shadows.sm,
  },
  sendBtnDisabled: { backgroundColor: colors.border },
});
