import { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../../src/store/authStore';
import { usePantries } from '../../../src/hooks/usePantries';
import { replaceInventoryForPantry } from '../../../src/db/inventory';
import { updatePantryTimestamp } from '../../../src/db/pantries';
import FoodPhotoAnalysisOverlay, {
  estimateAnalysisDurationMs,
  rememberAnalysisDuration,
} from '../../../src/components/FoodPhotoAnalysisOverlay';
import { analyzeImage } from '../../../src/services/gemma4Mock';
import { useDonationFlowStore } from '../../../src/store/donationFlowStore';
import { colors, fontSize, fontWeight, radii, shadows, spacing } from '../../../src/theme';

const DONATION_COMPLETION_POINTS = 10;

export default function DonationCompletePhotoScreen() {
  const router = useRouter();
  const { id, pantry } = useLocalSearchParams<{ id?: string; pantry?: string; food?: string }>();
  const [analysisImageUri, setAnalysisImageUri] = useState<string | null>(null);
  const [analysisEstimateMs, setAnalysisEstimateMs] = useState(() => estimateAnalysisDurationMs());
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const addScore = useAuthStore((state) => state.addScore);
  const setCompletionPhotoUri = useDonationFlowStore((state) => state.setCompletionPhotoUri);
  const { invalidate } = usePantries();

  async function analyzeAndCompleteDonation(imageUri: string, base64?: string | null) {
    const startedAt = Date.now();
    const pantryId = Number(id);

    setAnalysisImageUri(imageUri);
    setAnalysisEstimateMs(estimateAnalysisDurationMs());
    setIsAnalyzing(true);

    try {
      const result = await analyzeImage(imageUri, base64 ?? undefined);
      rememberAnalysisDuration(Date.now() - startedAt);

      if (Number.isFinite(pantryId)) {
        replaceInventoryForPantry(
          pantryId,
          result.categories.map((category) => ({
            category: category.name,
            items: category.items,
          }))
        );
        updatePantryTimestamp(pantryId, result.fullnessPercent);
        invalidate();
      }

      const updatedUser = addScore(DONATION_COMPLETION_POINTS);
      setCompletionPhotoUri(imageUri);
      if (Platform.OS !== 'web') Vibration.vibrate(80);
      setIsAnalyzing(false);
      setAnalysisImageUri(null);
      router.replace({
        pathname: '/(tabs)/donate/thanks',
        params: {
          pantry: pantry ?? '',
          points: String(DONATION_COMPLETION_POINTS),
          total: updatedUser?.score !== undefined ? String(updatedUser.score) : '',
          photoUri: imageUri,
        },
      } as never);
    } catch {
      setIsAnalyzing(false);
      setAnalysisImageUri(null);
      Alert.alert('Analysis failed', 'The model could not analyze this pantry photo. Please try another photo.');
    }
  }

  async function takeCompletionPhoto() {
    if (Platform.OS === 'web') {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        base64: true,
      });
      if (res.canceled || !res.assets[0]) return;
      await analyzeAndCompleteDonation(res.assets[0].uri, res.assets[0].base64);
      return;
    } else {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Take a quick photo of the pantry to complete your donation.');
        return;
      }

      const res = await ImagePicker.launchCameraAsync({ quality: 0.8, base64: true });
      if (res.canceled || !res.assets[0]) return;
      await analyzeAndCompleteDonation(res.assets[0].uri, res.assets[0].base64);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      {isAnalyzing && (
        <FoodPhotoAnalysisOverlay imageUri={analysisImageUri} estimatedMs={analysisEstimateMs} />
      )}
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
          <Text style={styles.title}>Please take a photo of the current pantry to complete your donation</Text>
          {pantry ? <Text style={styles.subtitle}>{pantry}</Text> : null}

          <Pressable style={styles.primaryAction} onPress={takeCompletionPhoto}>
            <Ionicons name="camera" size={18} color={colors.surface} />
            <Text style={styles.primaryActionText}>Take Photo</Text>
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
});
