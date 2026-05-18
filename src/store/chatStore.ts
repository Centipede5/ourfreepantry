import { create } from 'zustand';
import type { ChatMessage } from '../types/chat';

interface ChatState {
  messages: ChatMessage[];
  isThinking: boolean;
  appendMessage: (msg: ChatMessage) => void;
  updateMessage: (id: string, updates: Partial<ChatMessage>) => void;
  completeToolCall: (id: string, result: unknown) => void;
  setThinking: (v: boolean) => void;
  clearMessages: () => void;
}

export const useChatStore = create<ChatState>((set) => ({
  messages: [],
  isThinking: false,
  appendMessage: (msg) =>
    set((s) => ({ messages: [...s.messages, msg] })),
  updateMessage: (id, updates) =>
    set((s) => ({
      messages: s.messages.map((m) => (m.id === id ? { ...m, ...updates } : m)),
    })),
  completeToolCall: (id, result) =>
    set((s) => ({
      messages: s.messages.map((m) =>
        m.id === id && m.toolCalls?.length
          ? {
              ...m,
              toolCalls: m.toolCalls.map((toolCall) => ({
                ...toolCall,
                status: 'done',
                result,
              })),
            }
          : m
      ),
    })),
  setThinking: (v) => set({ isThinking: v }),
  clearMessages: () => set({ messages: [] }),
}));
