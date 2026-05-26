import { useState } from 'react';
import {
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import CategoryBadge from '../../../src/components/CategoryBadge';
import TermsGate from '../../../src/components/TermsGate';
import { replaceInventoryForPantry } from '../../../src/db/inventory';
import { updatePantryTimestamp } from '../../../src/db/pantries';
import { savePantryPhoto } from '../../../src/db/photos';
import { useLocation } from '../../../src/hooks/useLocation';
import { usePantries } from '../../../src/hooks/usePantries';
import { usePhotoAnalysisLauncher } from '../../../src/hooks/usePhotoAnalysisLauncher';
import { useAuthStore } from '../../../src/store/authStore';
import { useAuthRequiredModalStore } from '../../../src/store/authRequiredModalStore';
import { useLegalConsentStore } from '../../../src/store/legalConsentStore';
import { colors, spacing, radii, fontSize, fontWeight, shadows } from '../../../src/theme';
import type { Gemma4Response } from '../../../src/types/gemma4';

type Step = 'pick' | 'review' | 'done';
const SCORE_PER_UPLOAD = 10;
const UPLOAD_RADIUS_KM = 50;
const UPLOAD_RESULT_LIMIT = 120;

export default function UploadScreen() {
  const [step, setStep] = useState<Step>('pick');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [result, setResult] = useState<Gemma4Response | null>(null);
  const [selectedPantryId, setSelectedPantryId] = useState<string | null>(null);
  const [scoreAwarded, setScoreAwarded] = useState(0);
  const [pendingTermsKind, setPendingTermsKind] = useState<'take' | 'upload' | null>(null);
  const { coords } = useLocation();
  const { pantries, invalidate } = usePantries(undefined, {
    center: coords,
    radiusKm: UPLOAD_RADIUS_KM,
    limit: UPLOAD_RESULT_LIMIT,
  });
  const currentUser = useAuthStore((s) => s.currentUser);
  const openAuthRequired = useAuthRequiredModalStore((s) => s.open);
  const addScore = useAuthStore((s) => s.addScore);
  const hasAcceptedCurrentTerms = useLegalConsentStore((s) => s.hasAcceptedCurrentTerms);
  const { launchAnalysis, analysisNode, isAnalyzing } = usePhotoAnalysisLauncher();

  function requireSignedInForUpload(): boolean {
    if (currentUser) return true;
    openAuthRequired();
    return false;
  }

  function launchInventoryAnalysis(kind: 'take' | 'upload') {
    if (!requireSignedInForUpload()) return;
    if (!hasAcceptedCurrentTerms()) {
      setPendingTermsKind(kind);
      return;
    }
    void launchAnalysis({
      mode: 'inventory',
      kind,
      context: { sourceScreen: 'upload' },
      copy: {
        analyzingTitle: 'Gemma4 is analyzing pantry stock',
        previewCaption: 'Looks good? Tap below to analyze the pantry stock.',
      },
      onSuccess: ({ photo, analysis }) => {
        setImageUri(photo.uri);
        setResult(analysis);
        setSelectedPantryId(null);
        setScoreAwarded(0);
        setStep('review');
      },
    });
  }

  function continueAfterTermsAccepted() {
    const kind = pendingTermsKind;
    setPendingTermsKind(null);
    if (kind) launchInventoryAnalysis(kind);
  }

  async function save() {
    if (!requireSignedInForUpload()) return;
    if (!result || !selectedPantryId) {
      Alert.alert('Select a pantry', 'Choose which pantry to save this inventory to.');
      return;
    }
    try {
      const photo = imageUri
        ? await savePantryPhoto({
            pantryId: selectedPantryId,
            imageUri,
            mode: 'inventory',
            fullnessPercent: result.fullnessPercent,
            analysis: result,
          })
        : null;
      await replaceInventoryForPantry(
        selectedPantryId,
        result.categories.map((category) => ({ category: category.name, items: category.items })),
        photo?.id
      );
      await updatePantryTimestamp(selectedPantryId, result.fullnessPercent);
      invalidate();
      if (Platform.OS !== 'web') Vibration.vibrate([0, 45, 35, 65]);
      if (currentUser) {
        await addScore(SCORE_PER_UPLOAD);
        setScoreAwarded(SCORE_PER_UPLOAD);
      } else {
        setScoreAwarded(0);
      }
      setStep('done');
    } catch (error) {
      Alert.alert('Save failed', error instanceof Error ? error.message : 'Could not save inventory.');
    }
  }

  function reset() {
    setStep('pick');
    setImageUri(null);
    setResult(null);
    setSelectedPantryId(null);
    setScoreAwarded(0);
  }

  return (
    <SafeAreaView style={styles.safe}>
      {analysisNode}
      <TermsGate
        visible={pendingTermsKind !== null}
        onAccepted={continueAfterTermsAccepted}
        onCancel={() => setPendingTermsKind(null)}
      />
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>Restock the network</Text>
          <Text style={styles.title}>Upload Stock</Text>
          <Text style={styles.accountHint}>
            {currentUser ? `Signed in as ${currentUser.name} - ${currentUser.score} pts` : 'Sign in from Account before uploading stock'}
          </Text>
        </View>
        {step !== 'pick' && (
          <Pressable onPress={reset} style={styles.resetBtn}>
            <Text style={styles.resetText}>Start Over</Text>
          </Pressable>
        )}
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {step === 'pick' && (
          <View style={styles.pickContainer}>
            <View style={styles.pickIllustration}>
              <Ionicons name="camera" size={64} color={colors.primary} />
            </View>
            <Text style={styles.pickTitle}>Photograph Pantry Stock</Text>
            <Text style={styles.pickSubtitle}>
              Take or upload a shelf photo. Gemma4 identifies the available food items and organizes the stock list.
            </Text>
            <Pressable
              style={[styles.primaryBtn, isAnalyzing && styles.disabledBtn]}
              onPress={() => launchInventoryAnalysis('take')}
              disabled={isAnalyzing}
            >
              <Ionicons name="camera" size={20} color={colors.surface} />
              <Text style={styles.primaryBtnText}>Take Photo</Text>
            </Pressable>
            <Pressable
              style={[styles.secondaryBtn, isAnalyzing && styles.disabledBtn]}
              onPress={() => launchInventoryAnalysis('upload')}
              disabled={isAnalyzing}
            >
              <Ionicons name="images-outline" size={20} color={colors.primary} />
              <Text style={styles.secondaryBtnText}>Upload Photo</Text>
            </Pressable>
          </View>
        )}

        {step === 'review' && result && (
          <View style={styles.reviewContainer}>
            {imageUri && (
              <Image source={{ uri: imageUri }} style={styles.previewSmall} resizeMode="cover" />
            )}
            <Text style={styles.reviewCaption}>{result.rawCaption}</Text>

            <Text style={styles.sectionLabel}>Detected Items</Text>
            {result.categories.map((category) => (
              <View key={category.name} style={styles.catCard}>
                <View style={styles.catHeader}>
                  <CategoryBadge category={category.name} />
                  <Text style={styles.confidence}>{Math.round(category.confidence * 100)}% confident</Text>
                </View>
                {category.items.map((item) => (
                  <View key={item} style={styles.itemRow}>
                    <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
                    <Text style={styles.itemText}>{item}</Text>
                  </View>
                ))}
              </View>
            ))}

            <Text style={styles.sectionLabel}>Save to Pantry</Text>
            <View style={styles.pantryPicker}>
              {pantries.map((pantry) => (
                <Pressable
                  key={pantry.id}
                  style={[styles.pantryOption, selectedPantryId === pantry.id && styles.pantrySelected]}
                  onPress={() => setSelectedPantryId(pantry.id)}
                >
                  <Ionicons
                    name={selectedPantryId === pantry.id ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={selectedPantryId === pantry.id ? colors.primary : colors.textMuted}
                  />
                  <Text style={[styles.pantryOptionText, selectedPantryId === pantry.id && styles.pantryOptionSelected]}>
                    {pantry.name}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable style={styles.primaryBtn} onPress={() => void save()}>
              <Ionicons name="save-outline" size={20} color={colors.surface} />
              <Text style={styles.primaryBtnText}>Save Inventory</Text>
            </Pressable>
          </View>
        )}

        {step === 'done' && (
          <View style={styles.doneContainer}>
            <Ionicons
              name={scoreAwarded > 0 ? 'trophy' : 'checkmark-circle'}
              size={72}
              color={scoreAwarded > 0 ? colors.accent : colors.success}
            />
            <Text style={styles.doneTitle}>Inventory Saved!</Text>
            {scoreAwarded > 0 && currentUser ? (
              <View style={styles.scoreAward}>
                <Ionicons name="sparkles" size={18} color={colors.warning} />
                <Text style={styles.scoreAwardText}>+{scoreAwarded} points</Text>
                <Text style={styles.scoreTotalText}>{currentUser.score} total</Text>
              </View>
            ) : (
              <View style={styles.guestAward}>
                <Ionicons name="person-circle-outline" size={18} color={colors.textMuted} />
                <Text style={styles.guestAwardText}>Sign in from Account to earn points on uploads.</Text>
              </View>
            )}
            <Text style={styles.doneSubtitle}>
              The pantry stock has been updated and is now visible to everyone nearby.
            </Text>
            <Pressable style={styles.primaryBtn} onPress={reset}>
              <Ionicons name="add-circle-outline" size={20} color={colors.surface} />
              <Text style={styles.primaryBtnText}>Upload Another</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: spacing.md,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    textTransform: 'uppercase',
  },
  title: { color: colors.text, fontSize: fontSize.xxxl, fontWeight: fontWeight.bold },
  accountHint: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    marginTop: 2,
  },
  resetBtn: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    ...shadows.sm,
  },
  resetText: { color: colors.primary, fontSize: fontSize.sm, fontWeight: fontWeight.medium },
  scroll: { flex: 1 },
  content: { padding: spacing.md, paddingBottom: 220 },
  pickContainer: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    paddingTop: spacing.xl,
    ...shadows.md,
  },
  pickIllustration: {
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: radii.xl,
    height: 120,
    justifyContent: 'center',
    marginBottom: spacing.lg,
    width: 120,
    ...shadows.sm,
  },
  pickTitle: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    marginBottom: spacing.sm,
  },
  pickSubtitle: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
    lineHeight: 22,
    marginBottom: spacing.xl,
    paddingHorizontal: spacing.md,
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
    backgroundColor: colors.surfaceTint,
    borderColor: colors.primary,
    borderRadius: radii.full,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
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
  disabledBtn: { opacity: 0.6 },
  reviewContainer: {},
  previewSmall: {
    borderRadius: radii.lg,
    height: 180,
    marginBottom: spacing.md,
    width: '100%',
  },
  reviewCaption: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontStyle: 'italic',
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  sectionLabel: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    marginBottom: spacing.sm,
    marginTop: spacing.md,
  },
  catCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.lg,
    borderWidth: 1,
    marginBottom: spacing.sm,
    padding: spacing.md,
    ...shadows.sm,
  },
  catHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  confidence: { color: colors.textMuted, fontSize: fontSize.xs },
  itemRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  itemText: { color: colors.text, fontSize: fontSize.md },
  pantryPicker: { marginBottom: spacing.md },
  pantryOption: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.lg,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.xs,
    padding: spacing.md,
    ...shadows.sm,
  },
  pantrySelected: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  pantryOptionText: { color: colors.text, flex: 1, fontSize: fontSize.md },
  pantryOptionSelected: { color: colors.primary, fontWeight: fontWeight.semibold },
  doneContainer: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    paddingTop: spacing.xxl,
    ...shadows.md,
  },
  doneTitle: {
    color: colors.text,
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    marginBottom: spacing.sm,
    marginTop: spacing.lg,
  },
  scoreAward: {
    alignItems: 'center',
    backgroundColor: colors.accentLight,
    borderColor: colors.accent,
    borderRadius: radii.full,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  scoreAwardText: {
    color: colors.warning,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  scoreTotalText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  guestAward: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  guestAwardText: {
    color: colors.textMuted,
    flex: 1,
    fontSize: fontSize.sm,
    textAlign: 'center',
  },
  doneSubtitle: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
    lineHeight: 22,
    marginBottom: spacing.xl,
    paddingHorizontal: spacing.md,
    textAlign: 'center',
  },
});
