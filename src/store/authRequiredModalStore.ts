import { create } from 'zustand';

interface AuthRequiredModalState {
  message?: string;
  title?: string;
  visible: boolean;
  close: () => void;
  open: (options?: { message?: string; title?: string }) => void;
}

export const useAuthRequiredModalStore = create<AuthRequiredModalState>((set) => ({
  message: undefined,
  title: undefined,
  visible: false,
  close: () => set({ visible: false }),
  open: (options) => set({
    message: options?.message,
    title: options?.title,
    visible: true,
  }),
}));
