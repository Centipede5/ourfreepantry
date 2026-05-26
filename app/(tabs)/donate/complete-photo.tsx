import { Platform, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { replaceInventoryForPantry } from '../../../src/db/inventory';
import { updatePantryTimestamp } from '../../../src/db/pantries';
import { savePantryPhoto } from '../../../src/db/photos';
import { usePhotoAnalysisLauncher } from '../../../src/hooks/usePhotoAnalysisLauncher';
import { useAuthStore } from '../../../src/store/authStore';
import { useDonationFlowStore } from '../../../src/store/donationFlowStore';
import { usePantryStore } from '../../../src/store/pantryStore';
import { colors, fontSize, fontWeight, radii, shadows, spacing } from '../../../src/theme';

const DONATION_COMPLETION_POINTS = 10;

export default function DonationCompletePhotoScreen() {
  const router = useRouter();
  const { id, pantry } = useLocalSearchParams<{ id?: string; pantry?: string; food?: string }>();
  const addScore = useAuthStore((state) => state.addScore);
  const setCompletionPhotoUri = useDonationFlowStore((state) => state.setCompletionPhotoUri);
  const invalidate = usePantryStore((state) => state.bump);
  const { launchAnalysis, analysisNode, isAnalyzing } = usePhotoAnalysisLauncher();

  function openCompletionPhoto(source: 'take' | 'upload') {
    void launchAnalysis({
      mode: 'completion',
      kind: source,
      context: {
        sourceScreen: 'donation_completion',
        pantryId: id,
        pantryName: pantry ?? '',
      },
      copy: {
        analyzingTitle: 'Gemma4 is analyzing pantry stock',
        previewCaption: 'Looks good? Tap below to complete your donation.',
      },
      onSuccess: async ({ photo, analysis }) => {
        const pantryId = id;
        if (pantryId) {
          const savedPhoto = await savePantryPhoto({
            pantryId,
            imageUri: photo.uri,
            mode: 'completion',
            fullnessPercent: analysis.fullnessPercent,
            analysis,
          });
          await replaceInventoryForPantry(
            pantryId,
            analysis.categories.map((category) => ({
              category: category.name,
              items: category.items,
            })),
            savedPhoto.id
          );
          await updatePantryTimestamp(pantryId, analysis.fullnessPercent);
          invalidate();
        }

        const updatedUser = await addScore(DONATION_COMPLETION_POINTS);
        setCompletionPhotoUri(photo.uri);
        if (Platform.OS !== 'web') Vibration.vibrate(80);
        router.replace({
          pathname: '/(tabs)/donate/thanks',
          params: {
            pantry: pantry ?? '',
            points: String(DONATION_COMPLETION_POINTS),
            total: updatedUser?.score !== undefined ? String(updatedUser.score) : '',
            photoUri: photo.uri,
          },
        } as never);
      },
    });
  }

  return (
    <SafeAreaView style={styles.safe}>
      {analysisNode}
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
      </View>

      <View style={styles.content}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Ionicons name="camera" size={48} color={colors.primary} />
          </View>
          <Text style={styles.title}>Take or upload a current pantry photo to complete your donation</Text>
          {pantry ? <Text style={styles.subtitle}>{pantry}</Text> : null}

          <Pressable
            style={[styles.primaryAction, isAnalyzing && styles.disabledAction]}
            onPress={() => openCompletionPhoto('take')}
            disabled={isAnalyzing}
          >
            <Ionicons name="camera" size={18} color={colors.surface} />
            <Text style={styles.primaryActionText}>Take Photo</Text>
          </Pressable>
          <Pressable
            style={[styles.secondaryAction, isAnalyzing && styles.disabledAction]}
            onPress={() => openCompletionPhoto('upload')}
            disabled={isAnalyzing}
          >
            <Ionicons name="images-outline" size={18} color={colors.primary} />
            <Text style={styles.secondaryActionText}>Upload Photo</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  backBtn: {
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderRadius: radii.full,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
    width: 40,
    ...shadows.sm,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.md,
    paddingBottom: 132,
  },
  card: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    ...shadows.md,
  },
  iconWrap: {
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: radii.xl,
    height: 104,
    justifyContent: 'center',
    width: 104,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    lineHeight: 26,
    marginTop: spacing.md,
    textAlign: 'center',
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
    lineHeight: 20,
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  primaryAction: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    width: '100%',
    ...shadows.sm,
  },
  primaryActionText: {
    color: colors.surface,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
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
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    width: '100%',
  },
  secondaryActionText: {
    color: colors.primary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  disabledAction: {
    opacity: 0.6,
  },
});
