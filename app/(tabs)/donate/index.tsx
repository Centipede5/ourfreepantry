import { useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import FoodPhotoAnalysisOverlay, {
  estimateAnalysisDurationMs,
  rememberAnalysisDuration,
} from '../../../src/components/FoodPhotoAnalysisOverlay';
import { analyzeDonationImage } from '../../../src/services/gemma4Mock';
import { useDonationFlowStore } from '../../../src/store/donationFlowStore';
import { colors, fontSize, fontWeight, radii, shadows, spacing } from '../../../src/theme';

export default function DonateFoodScreen() {
  const router = useRouter();
  const setAnalysisResult = useDonationFlowStore((state) => state.setAnalysisResult);
  const skipDonationPhoto = useDonationFlowStore((state) => state.skipPhoto);
  const [analysisImageUri, setAnalysisImageUri] = useState<string | null>(null);
  const [analysisEstimateMs, setAnalysisEstimateMs] = useState(() => estimateAnalysisDurationMs());
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  async function analyzeDonationPhoto(uri: string, base64?: string | null) {
    const startedAt = Date.now();
    setAnalysisImageUri(uri);
    setAnalysisEstimateMs(estimateAnalysisDurationMs());
    setIsAnalyzing(true);

    try {
      const result = await analyzeDonationImage(uri, base64 ?? undefined);
      rememberAnalysisDuration(Date.now() - startedAt);
      setAnalysisResult(uri, result);
      router.push('/(tabs)/donate/recommendations' as never);
    } catch {
      Alert.alert('Analysis failed', 'The model could not identify the donated food. Please try another photo.');
    } finally {
      setIsAnalyzing(false);
      setAnalysisImageUri(null);
    }
  }

  async function addDonationPhoto() {
    if (Platform.OS === 'web') {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        base64: true,
      });
      if (!res.canceled && res.assets[0]) {
        await analyzeDonationPhoto(res.assets[0].uri, res.assets[0].base64);
      }
      return;
    }

    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow camera access to continue.');
      return;
    }

    const res = await ImagePicker.launchCameraAsync({ quality: 0.8, base64: true });
    if (!res.canceled && res.assets[0]) {
      await analyzeDonationPhoto(res.assets[0].uri, res.assets[0].base64);
    }
  }

  function skipPhoto() {
    skipDonationPhoto();
    router.push('/(tabs)/donate/recommendations' as never);
  }

  return (
    <SafeAreaView style={styles.safe}>
      {isAnalyzing && (
        <FoodPhotoAnalysisOverlay
          imageUri={analysisImageUri}
          estimatedMs={analysisEstimateMs}
          title="Analyzing donated food"
        />
      )}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>Donation routing</Text>
          <Text style={styles.title}>Donate Food</Text>
          <Text style={styles.subtitle}>Take a photo or skip.</Text>
        </View>

        <View style={styles.photoPanel}>
          <View style={styles.photoIcon}>
            <Ionicons name="camera" size={42} color={colors.primary} />
          </View>
          <View style={styles.photoTextWrap}>
            <Text style={styles.panelTitle}>Take a photo or skip</Text>
            <Text style={styles.panelCopy}>
              Add a photo to match your food with nearby pantry needs, or skip to see general donation spots.
            </Text>
          </View>
          <View style={styles.actionGrid}>
            <Pressable style={styles.primaryAction} onPress={addDonationPhoto}>
              <Ionicons name="camera" size={17} color={colors.surface} />
              <Text style={styles.primaryActionText}>Add a photo of your food donation</Text>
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
