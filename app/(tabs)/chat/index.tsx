import { useState, useRef } from 'react';
import {
  Alert,
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  FlatList,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LLM_PROVIDER } from '../../../src/services/llmConfig';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useChatStore } from '../../../src/store/chatStore';
import { sendMessage } from '../../../src/services/aiChatMock';
import { submitAiReport } from '../../../src/db/aiReports';
import ChatBubble from '../../../src/components/ChatBubble';
import ToolCallBubble from '../../../src/components/ToolCallBubble';
import { useLocation } from '../../../src/hooks/useLocation';
import { colors, spacing, radii, fontSize, fontWeight, shadows } from '../../../src/theme';
import type { ChatMessage } from '../../../src/types/chat';

const DIET_OPTIONS = ['vegetarian', 'vegan', 'halal', 'kosher'];
const ALLERGY_OPTIONS = ["dairy","eggs","peanuts","tree nuts","fish","shellfish","soy","wheat","sesame"];

export function FoodAssistantChat() {
  const [input, setInput] = useState('');
  const [reportedMessageIds, setReportedMessageIds] = useState<Set<string>>(() => new Set());
  const [dietChoice, setDietChoice] = useState(DIET_OPTIONS[0]);
  const [allergyChoice, setAllergyChoice] = useState(ALLERGY_OPTIONS[0]);
  const [openDropdown, setOpenDropdown] = useState<'diet' | 'allergy' | 'combinedDiet' | 'combinedAllergy' | null>(null);
  const { messages, isThinking, appendMessage, updateMessage, completeToolCall, setThinking, clearMessages } = useChatStore();
  const { coords } = useLocation();
  const tabBarHeight = useBottomTabBarHeight();
  const listRef = useRef<FlatList>(null);
  const displayedMessages: ChatMessage[] = isThinking
    ? [
        ...messages,
        {
          id: 'assistant-loading',
          role: 'thinking',
          content: 'Checking nearby pantries...',
          timestamp: Date.now(),
        },
      ]
    : messages;

  const dietPrompt = `Find ${dietChoice} food near me`;
  const allergyPrompt = `I am allergic to ${allergyChoice}, help me find food near me`;
  const combinedPrompt = `I am allergic to ${allergyChoice}, please help me find a ${dietChoice} meal near me`;

  function submitSuggestion(text: string) {
    setOpenDropdown(null);
    void submit(text);
  }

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
        onThinking: () => {
          setThinking(true);
          setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
        },
        onToolStart: (msg) => {
          appendMessage(msg);
          setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
        },
        onToolDone: (msgId, result) => {
          completeToolCall(msgId, result);
          setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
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
    if (item.toolCalls?.length) {
      return (
        <>
          {item.toolCalls.map((toolCall) => (
            <ToolCallBubble key={toolCall.id} toolCall={toolCall} />
          ))}
        </>
      );
    }
    return (
      <ChatBubble
        message={item}
        reported={reportedMessageIds.has(item.id)}
        onReport={item.role === 'assistant' ? confirmReportAiMessage : undefined}
      />
    );
  }

  function confirmReportAiMessage(message: ChatMessage) {
    Alert.alert(
      'Report AI response?',
      'This sends the response and recent chat context to OurFreePantry for safety review.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Report',
          style: 'destructive',
          onPress: () => {
            void submitAiReport(message, messages)
              .then(() => {
                setReportedMessageIds((current) => new Set(current).add(message.id));
                Alert.alert('Report submitted', 'Thanks. We saved this AI response report for review.');
              })
              .catch((error) => {
                Alert.alert(
                  'Report failed',
                  error instanceof Error ? error.message : 'Could not submit this report.'
                );
              });
          },
        },
      ]
    );
  }

  return (
    <>
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>Smart pantry guide</Text>
            <Text style={styles.title}>Food Assistant</Text>
            <Text style={styles.subtitle}>
              {LLM_PROVIDER === 'litert'
                ? 'Powered by Gemma4 E2B via LiteRT-LM'
                : 'Powered by Gemma4 via Firebase AI'}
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
          <ScrollView
            contentContainerStyle={styles.emptyState}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.emptyIcon}>
              <Ionicons name="sparkles" size={38} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>Ask about food near you</Text>
            <Text style={styles.emptySubtitle}>
              I can help you find specific foods, discover pantries, or plan a meal with what's available.
            </Text>
            <View style={styles.suggestions}>
              <Pressable style={styles.suggestion} onPress={() => submitSuggestion('Find rice near me')}>
                <Text
                  style={styles.suggestionText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                >
                  Find rice near me
                </Text>
                <View style={styles.suggestionIcon}>
                  <Ionicons name="send" size={14} color={colors.surface} />
                </View>
              </Pressable>

              <View style={styles.promptBuilder}>
                <View style={styles.promptActionRow}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.promptSentenceScroll}
                    contentContainerStyle={styles.promptSentence}
                  >
                    <Text style={styles.promptText} numberOfLines={1}>Find me</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Choose dietary preference"
                      style={styles.dropdownButton}
                      onPress={() => setOpenDropdown(openDropdown === 'diet' ? null : 'diet')}
                    >
                      <Text style={styles.dropdownText} numberOfLines={1}>{dietChoice}</Text>
                      <Ionicons name="chevron-down" size={14} color={colors.primary} />
                    </Pressable>
                    <Text style={styles.promptText} numberOfLines={1}>food near me</Text>
                  </ScrollView>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ask dietary prompt"
                    style={styles.promptSendButton}
                    onPress={() => submitSuggestion(dietPrompt)}
                  >
                    <Ionicons name="send" size={14} color={colors.surface} />
                  </Pressable>
                </View>
                {openDropdown === 'diet' && (
                  <View style={styles.dropdownMenu}>
                    {DIET_OPTIONS.map((option) => (
                      <Pressable
                        key={option}
                        style={[styles.dropdownOption, option === dietChoice && styles.dropdownOptionSelected]}
                        onPress={() => {
                          setDietChoice(option);
                          setOpenDropdown(null);
                        }}
                      >
                        <Text
                          style={[
                            styles.dropdownOptionText,
                            option === dietChoice && styles.dropdownOptionTextSelected,
                          ]}
                        >
                          {option}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>

              <View style={styles.promptBuilder}>
                <View style={styles.promptActionRow}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.promptSentenceScroll}
                    contentContainerStyle={styles.promptSentence}
                  >
                    <Text style={styles.promptText} numberOfLines={1}>I have a</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Choose allergy"
                      style={styles.dropdownButton}
                      onPress={() => setOpenDropdown(openDropdown === 'allergy' ? null : 'allergy')}
                    >
                      <Text style={styles.dropdownText} numberOfLines={1}>{allergyChoice}</Text>
                      <Ionicons name="chevron-down" size={14} color={colors.primary} />
                    </Pressable>
                    <Text style={styles.promptText} numberOfLines={1}>allergy, help me find food near me</Text>
                  </ScrollView>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ask allergy prompt"
                    style={styles.promptSendButton}
                    onPress={() => submitSuggestion(allergyPrompt)}
                  >
                    <Ionicons name="send" size={14} color={colors.surface} />
                  </Pressable>
                </View>
                {openDropdown === 'allergy' && (
                  <View style={styles.dropdownMenu}>
                    {ALLERGY_OPTIONS.map((option) => (
                      <Pressable
                        key={option}
                        style={[styles.dropdownOption, option === allergyChoice && styles.dropdownOptionSelected]}
                        onPress={() => {
                          setAllergyChoice(option);
                          setOpenDropdown(null);
                        }}
                      >
                        <Text
                          style={[
                            styles.dropdownOptionText,
                            option === allergyChoice && styles.dropdownOptionTextSelected,
                          ]}
                        >
                          {option}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>

              <View style={styles.promptBuilder}>
                <View style={styles.promptActionRow}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.promptSentenceScroll}
                    contentContainerStyle={styles.promptSentence}
                  >
                    <Text style={styles.promptText} numberOfLines={1}>I am allergic to</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Choose combined prompt allergy"
                      style={styles.dropdownButton}
                      onPress={() => setOpenDropdown(openDropdown === 'combinedAllergy' ? null : 'combinedAllergy')}
                    >
                      <Text style={styles.dropdownText} numberOfLines={1}>{allergyChoice}</Text>
                      <Ionicons name="chevron-down" size={14} color={colors.primary} />
                    </Pressable>
                    <Text style={styles.promptText} numberOfLines={1}>, please help me find a</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Choose combined prompt dietary preference"
                      style={styles.dropdownButton}
                      onPress={() => setOpenDropdown(openDropdown === 'combinedDiet' ? null : 'combinedDiet')}
                    >
                      <Text style={styles.dropdownText} numberOfLines={1}>{dietChoice}</Text>
                      <Ionicons name="chevron-down" size={14} color={colors.primary} />
                    </Pressable>
                    <Text style={styles.promptText} numberOfLines={1}>meal near me</Text>
                  </ScrollView>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ask combined allergy and preference prompt"
                    style={styles.promptSendButton}
                    onPress={() => submitSuggestion(combinedPrompt)}
                  >
                    <Ionicons name="send" size={14} color={colors.surface} />
                  </Pressable>
                </View>
                {openDropdown === 'combinedAllergy' && (
                  <View style={styles.dropdownMenu}>
                    {ALLERGY_OPTIONS.map((option) => (
                      <Pressable
                        key={option}
                        style={[styles.dropdownOption, option === allergyChoice && styles.dropdownOptionSelected]}
                        onPress={() => {
                          setAllergyChoice(option);
                          setOpenDropdown(null);
                        }}
                      >
                        <Text
                          style={[
                            styles.dropdownOptionText,
                            option === allergyChoice && styles.dropdownOptionTextSelected,
                          ]}
                        >
                          {option}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
                {openDropdown === 'combinedDiet' && (
                  <View style={styles.dropdownMenu}>
                    {DIET_OPTIONS.map((option) => (
                      <Pressable
                        key={option}
                        style={[styles.dropdownOption, option === dietChoice && styles.dropdownOptionSelected]}
                        onPress={() => {
                          setDietChoice(option);
                          setOpenDropdown(null);
                        }}
                      >
                        <Text
                          style={[
                            styles.dropdownOptionText,
                            option === dietChoice && styles.dropdownOptionTextSelected,
                          ]}
                        >
                          {option}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>

              <Pressable style={styles.suggestion} onPress={() => submitSuggestion('Help me make a meal from pantry food near me')}>
                <Text
                  style={styles.suggestionText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.72}
                >
                  Help me make a meal from pantry food near me
                </Text>
                <View style={styles.suggestionIcon}>
                  <Ionicons name="send" size={14} color={colors.surface} />
                </View>
              </Pressable>
            </View>
          </ScrollView>
        ) : (
          <FlatList
            ref={listRef}
            data={displayedMessages}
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
    </>
  );
}

export default function ChatScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <FoodAssistantChat />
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
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    textTransform: 'uppercase',
  },
  title: { fontSize: fontSize.xxl, fontWeight: fontWeight.bold, color: colors.text },
  subtitle: { fontSize: fontSize.xs, color: colors.textMuted, marginTop: 2 },
  clearBtn: {
    width: 36, height: 36, borderRadius: radii.full,
    backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center',
    borderColor: colors.border, borderWidth: 1, ...shadows.sm,
  },
  messageList: { paddingVertical: spacing.sm, paddingBottom: spacing.md },

  emptyState: {
    alignItems: 'center',
    flexGrow: 1,
    justifyContent: 'flex-start',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  emptyIcon: {
    width: 62, height: 62, borderRadius: radii.lg,
    backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center',
    marginBottom: spacing.sm,
    ...shadows.md,
  },
  emptyTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold, color: colors.text, marginBottom: spacing.xs },
  emptySubtitle: {
    fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center',
    lineHeight: 18, marginBottom: spacing.sm,
  },
  suggestions: { width: '100%', gap: spacing.sm },
  suggestion: {
    alignItems: 'center',
    backgroundColor: colors.surface, borderRadius: radii.md,
    borderWidth: 1, borderColor: colors.border,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
    minHeight: 48,
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    ...shadows.sm,
  },
  suggestionText: {
    color: colors.primary,
    flex: 1,
    fontSize: fontSize.md,
    fontWeight: fontWeight.medium,
    lineHeight: 20,
    minWidth: 0,
  },
  suggestionIcon: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    flexShrink: 0,
    height: 30,
    justifyContent: 'center',
    width: 30,
  },
  promptBuilder: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing.xs,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    ...shadows.sm,
  },
  promptActionRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs + 2,
    justifyContent: 'space-between',
    minHeight: 34,
  },
  promptSentenceScroll: {
    flex: 1,
    maxWidth: '100%',
    minWidth: 0,
  },
  promptSentence: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs - 1,
    paddingRight: spacing.xs,
    minHeight: 34,
  },
  promptText: {
    color: colors.text,
    fontSize: 10.5,
    fontWeight: fontWeight.medium,
    lineHeight: 15,
  },
  dropdownButton: {
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderColor: colors.borderStrong,
    borderRadius: radii.full,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs - 1,
    paddingHorizontal: spacing.xs + 1,
    paddingVertical: spacing.xs - 1,
  },
  dropdownText: {
    color: colors.primary,
    fontSize: 10.5,
    fontWeight: fontWeight.bold,
  },
  dropdownMenu: {
    backgroundColor: colors.surfaceTint,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    padding: spacing.xs,
  },
  dropdownOption: {
    borderRadius: radii.sm,
    flexGrow: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs + 2,
  },
  dropdownOptionSelected: {
    backgroundColor: colors.primaryLight,
  },
  dropdownOptionText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    textTransform: 'capitalize',
  },
  dropdownOptionTextSelected: {
    color: colors.primary,
  },
  askButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    flexDirection: 'row',
    gap: spacing.xs,
    minHeight: 32,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  askButtonText: {
    color: colors.surface,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  promptSendButton: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    height: 30,
    justifyContent: 'center',
    flexShrink: 0,
    width: 30,
  },

  inputRow: {
    flexDirection: 'row', alignItems: 'flex-end',
    paddingHorizontal: spacing.md, paddingTop: spacing.sm,
    backgroundColor: colors.background,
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
