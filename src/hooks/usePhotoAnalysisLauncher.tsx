import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import FoodPhotoAnalysisOverlay, {
  estimateAnalysisDurationMs,
  rememberAnalysisDuration,
} from '../components/FoodPhotoAnalysisOverlay';
import { saveModelScanLog } from '../db/modelScanLogs';
import { analyzeDonationImage, analyzeImage } from '../services/gemma4Mock';
import { colors, fontSize, fontWeight, radii, shadows, spacing } from '../theme';
import type { Gemma4Response } from '../types/gemma4';

export type PhotoAnalysisMode = 'donation' | 'completion' | 'inventory';
export type PhotoAnalysisKind = 'take' | 'upload';

export interface PhotoAnalysisPhoto {
  uri: string;
  base64: string | null;
}

export interface PhotoAnalysisResult {
  mode: PhotoAnalysisMode;
  photo: PhotoAnalysisPhoto;
  analysis: Gemma4Response;
  scanLogId?: string;
  context?: Record<string, unknown>;
}

interface PhotoAnalysisCopy {
  analyzingTitle?: string;
  previewCaption?: string;
  permissionMessage?: string;
  aiErrorMessage?: string;
}

interface LaunchAnalysisOptions {
  mode: PhotoAnalysisMode;
  kind: PhotoAnalysisKind;
  requirePreview?: boolean;
  copy?: PhotoAnalysisCopy;
  context?: Record<string, unknown>;
  onSuccess: (result: PhotoAnalysisResult) => void | Promise<void>;
  onCancel?: () => void;
  onError?: (error: unknown) => void;
}

interface ActiveSession extends LaunchAnalysisOptions {
  photo: PhotoAnalysisPhoto;
}

function defaultAnalyzingTitle(mode: PhotoAnalysisMode): string {
  return mode === 'donation' ? 'Gemma4 is analyzing your donation' : 'Gemma4 is analyzing pantry stock';
}

function defaultPreviewCaption(mode: PhotoAnalysisMode): string {
  if (mode === 'donation') return 'Looks good? Tap below to detect your donation items.';
  if (mode === 'completion') return 'Looks good? Tap below to complete your donation.';
  return 'Looks good? Tap below to analyze the pantry stock.';
}

function defaultPermissionMessage(kind: PhotoAnalysisKind): string {
  return kind === 'take' ? 'Allow camera access to continue.' : 'Allow photo access to continue.';
}

export function usePhotoAnalysisLauncher() {
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisEstimateMs, setAnalysisEstimateMs] = useState(() => estimateAnalysisDurationMs());

  const dismissPreview = useCallback(() => {
    const active = session;
    setSession(null);
    active?.onCancel?.();
  }, [session]);

  const runAnalysis = useCallback(async (active: ActiveSession) => {
    const startedAt = Date.now();
    setAnalysisEstimateMs(estimateAnalysisDurationMs());
    setIsAnalyzing(true);

    try {
      const analysis = active.mode === 'donation'
        ? await analyzeDonationImage(active.photo.uri, active.photo.base64 ?? undefined)
        : await analyzeImage(active.photo.uri, active.photo.base64 ?? undefined);
      const scanLogId = await saveModelScanLog({
        mode: active.mode,
        kind: active.kind,
        result: analysis,
        context: active.context,
      }).catch((error) => {
        console.warn('Failed to save model scan log', error);
        return undefined;
      });

      rememberAnalysisDuration(Date.now() - startedAt);
      await active.onSuccess({
        mode: active.mode,
        photo: active.photo,
        analysis,
        scanLogId,
        context: active.context,
      });
      setSession(null);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      console.warn('Food photo analysis failed', error);
      active.onError?.(error);
      const isHostedAiError = detail.includes('Firebase AI');
      const message = isHostedAiError
        ? active.copy?.aiErrorMessage ?? 'Firebase AI error'
        : detail || 'The model could not analyze this photo. Please try again.';
      Alert.alert('Analysis failed', message);
    } finally {
      setIsAnalyzing(false);
    }
  }, []);

  const launchAnalysis = useCallback(async (options: LaunchAnalysisOptions) => {
    const permission = options.kind === 'take'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (permission.status !== 'granted') {
      Alert.alert(
        'Permission needed',
        options.copy?.permissionMessage ?? defaultPermissionMessage(options.kind)
      );
      return;
    }

    const pickerOptions: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.8,
      base64: true,
    };
    const response = options.kind === 'take' && Platform.OS !== 'web'
      ? await ImagePicker.launchCameraAsync(pickerOptions)
      : await ImagePicker.launchImageLibraryAsync(pickerOptions);

    if (response.canceled || !response.assets[0]) {
      options.onCancel?.();
      return;
    }

    const active: ActiveSession = {
      ...options,
      requirePreview: options.requirePreview ?? true,
      photo: {
        uri: response.assets[0].uri,
        base64: response.assets[0].base64 ?? null,
      },
    };
    setSession(active);

    if (active.requirePreview === false) {
      await runAnalysis(active);
    }
  }, [runAnalysis]);

  const analysisNode = useMemo(() => {
    if (!session) return null;

    const analyzingTitle = session.copy?.analyzingTitle ?? defaultAnalyzingTitle(session.mode);
    const previewCaption = session.copy?.previewCaption ?? defaultPreviewCaption(session.mode);

    return (
      <>
        <Modal
          transparent
          animationType="fade"
          visible={!isAnalyzing && session.requirePreview !== false}
          onRequestClose={dismissPreview}
        >
          <View style={styles.previewOverlay}>
            <View style={styles.previewPanel}>
              <Image source={{ uri: session.photo.uri }} style={styles.previewImage} resizeMode="cover" />
              <Text style={styles.previewCaption}>{previewCaption}</Text>
              <Pressable style={styles.primaryBtn} onPress={() => void runAnalysis(session)}>
                <Ionicons name="sparkles" size={20} color={colors.surface} />
                <Text style={styles.primaryBtnText}>
                  Analyze with {Platform.OS === 'web' ? 'Gemma4' : 'Gemma4 E2B'}
                </Text>
              </Pressable>
              <Pressable style={styles.secondaryBtn} onPress={dismissPreview}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
        {isAnalyzing && (
          <FoodPhotoAnalysisOverlay
            imageUri={session.photo.uri}
            estimatedMs={analysisEstimateMs}
            title={analyzingTitle}
          />
        )}
      </>
    );
  }, [analysisEstimateMs, dismissPreview, isAnalyzing, runAnalysis, session]);

  return {
    launchAnalysis,
    analysisNode,
    isAnalyzing,
  };
}

const styles = StyleSheet.create({
  previewOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: spacing.md,
  },
  previewPanel: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    maxWidth: 420,
    padding: spacing.md,
    width: '100%',
    ...shadows.lg,
  },
  previewImage: {
    borderRadius: radii.lg,
    height: 260,
    marginBottom: spacing.md,
    width: '100%',
  },
  previewCaption: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
    lineHeight: 22,
    marginBottom: spacing.lg,
    textAlign: 'center',
  },
  primaryBtn: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'center',
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    width: '100%',
    ...shadows.sm,
  },
  primaryBtnText: {
    color: colors.surface,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  secondaryBtn: {
    alignItems: 'center',
    borderColor: colors.borderStrong,
    borderRadius: radii.full,
    borderWidth: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    width: '100%',
  },
  secondaryBtnText: {
    color: colors.primary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
});
