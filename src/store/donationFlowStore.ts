import { create } from 'zustand';
import type { Gemma4Response } from '../types/gemma4';

interface DonationFlowState {
  analysis: Gemma4Response | null;
  completionPhotoUri: string | null;
  imageUri: string | null;
  skippedPhoto: boolean;
  resetDonationFlow: () => void;
  setAnalysisResult: (imageUri: string, analysis: Gemma4Response) => void;
  setCompletionPhotoUri: (imageUri: string) => void;
  skipPhoto: () => void;
  updateAnalysis: (updater: (current: Gemma4Response | null) => Gemma4Response | null) => void;
}

export const useDonationFlowStore = create<DonationFlowState>((set) => ({
  analysis: null,
  completionPhotoUri: null,
  imageUri: null,
  skippedPhoto: false,
  resetDonationFlow: () =>
    set({ analysis: null, completionPhotoUri: null, imageUri: null, skippedPhoto: false }),
  setAnalysisResult: (imageUri, analysis) => set({ analysis, imageUri, skippedPhoto: false }),
  setCompletionPhotoUri: (imageUri) => set({ completionPhotoUri: imageUri }),
  skipPhoto: () => set({ analysis: null, imageUri: null, skippedPhoto: true }),
  updateAnalysis: (updater) => set((state) => ({ analysis: updater(state.analysis) })),
}));
