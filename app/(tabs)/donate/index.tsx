import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { usePhotoAnalysisLauncher } from '../../../src/hooks/usePhotoAnalysisLauncher';
import { useDonationFlowStore } from '../../../src/store/donationFlowStore';
import { colors, fontSize, fontWeight, radii, shadows, spacing } from '../../../src/theme';

export default function DonateFoodScreen() {
  const router = useRouter();
  const skipDonationPhoto = useDonationFlowStore((state) => state.skipPhoto);
  const setAnalysisResult = useDonationFlowStore((state) => state.setAnalysisResult);
  const { launchAnalysis, analysisNode, isAnalyzing } = usePhotoAnalysisLauncher();

  function addDonationPhoto(source: 'take' | 'upload') {
    void launchAnalysis({
      mode: 'donation',
      kind: source,
      context: { sourceScreen: 'donate' },
      copy: {
        analyzingTitle: 'Gemma4 is analyzing your donation',
        previewCaption: 'Looks good? Tap below to detect your donation items.',
      },
      onSuccess: ({ photo, analysis }) => {
        setAnalysisResult(photo.uri, analysis);
        router.push('/(tabs)/donate/recommendations' as never);
      },
    });
  }

  function skipPhoto() {
    skipDonationPhoto();
    router.push('/(tabs)/donate/recommendations' as never);
  }

  return (
    <SafeAreaView style={styles.safe}>
      {analysisNode}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>Donation routing</Text>
          <Text style={styles.title}>Donate Food</Text>
          <Text style={styles.subtitle}>Take or upload a photo, or skip.</Text>
        </View>

        <View style={styles.photoPanel}>
          <View style={styles.photoIcon}>
            <Ionicons name="camera" size={42} color={colors.primary} />
          </View>
          <View style={styles.photoTextWrap}>
            <Text style={styles.panelTitle}>Take or upload a photo</Text>
            <Text style={styles.panelCopy}>
              Add a photo to match your food with nearby pantry needs, or skip to see general donation spots.
            </Text>
          </View>
          <View style={styles.actionGrid}>
            <Pressable
              style={[styles.primaryAction, isAnalyzing && styles.disabledAction]}
              onPress={() => addDonationPhoto('take')}
              disabled={isAnalyzing}
            >
              <Ionicons name="camera" size={17} color={colors.surface} />
              <Text style={styles.primaryActionText}>Take Photo</Text>
            </Pressable>
            <Pressable
              style={[styles.secondaryAction, isAnalyzing && styles.disabledAction]}
              onPress={() => addDonationPhoto('upload')}
              disabled={isAnalyzing}
            >
              <Ionicons name="images-outline" size={17} color={colors.primary} />
              <Text style={styles.secondaryActionText}>Upload Photo</Text>
            </Pressable>
            <Pressable style={styles.skipAction} onPress={skipPhoto}>
              <Text style={styles.skipActionText}>Skip</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: {
    padding: spacing.md,
    paddingBottom: 132,
    gap: spacing.md,
  },
  header: {
    alignItems: 'flex-start',
    paddingTop: spacing.lg,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    textTransform: 'uppercase',
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xxxl,
    fontWeight: fontWeight.bold,
    marginTop: 2,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    lineHeight: 19,
    marginTop: 3,
  },
  photoPanel: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.md,
    ...shadows.md,
  },
  photoIcon: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: radii.xl,
    height: 120,
    justifyContent: 'center',
    marginBottom: spacing.md,
    overflow: 'hidden',
    width: 120,
  },
  photoTextWrap: {
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  panelTitle: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    textAlign: 'center',
  },
  panelCopy: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  actionGrid: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  primaryAction: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    width: '100%',
    ...shadows.sm,
  },
  primaryActionText: {
    color: colors.surface,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    textAlign: 'center',
  },
  secondaryAction: {
    alignItems: 'center',
    backgroundColor: colors.surfaceTint,
    borderColor: colors.borderStrong,
    borderRadius: radii.full,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    width: '100%',
  },
  secondaryActionText: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  disabledAction: {
    opacity: 0.6,
  },
  skipAction: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  skipActionText: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
});
