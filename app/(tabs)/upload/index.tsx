import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  ScrollView,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { analyzeImage } from '../../../src/services/gemma4Mock';
import { usePantries } from '../../../src/hooks/usePantries';
import { replaceInventoryForPantry } from '../../../src/db/inventory';
import { updatePantryTimestamp } from '../../../src/db/pantries';
import LoadingOverlay from '../../../src/components/LoadingOverlay';
import CategoryBadge from '../../../src/components/CategoryBadge';
import { colors, spacing, radii, fontSize, fontWeight } from '../../../src/theme';
import type { Gemma4Response } from '../../../src/types/gemma4';

type Step = 'pick' | 'preview' | 'analyzing' | 'review' | 'done';

export default function UploadScreen() {
  const [step, setStep] = useState<Step>('pick');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [result, setResult] = useState<Gemma4Response | null>(null);
  const [selectedPantryId, setSelectedPantryId] = useState<number | null>(null);
  const { pantries, invalidate } = usePantries();

  async function pickFromLibrary() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow photo access to continue.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      base64: true,
    });
    if (!res.canceled && res.assets[0]) {
      setImageUri(res.assets[0].uri);
      setImageBase64(res.assets[0].base64 ?? null);
      setStep('preview');
    }
  }

  async function takePhoto() {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow camera access to continue.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.8, base64: true });
    if (!res.canceled && res.assets[0]) {
      setImageUri(res.assets[0].uri);
      setImageBase64(res.assets[0].base64 ?? null);
      setStep('preview');
    }
  }

  async function analyze() {
    if (!imageUri) return;
    setStep('analyzing');
    try {
      const res = await analyzeImage(imageUri, imageBase64 ?? undefined);
      setResult(res);
      setStep('review');
    } catch {
      Alert.alert('Error', 'Analysis failed. Please try again.');
      setStep('preview');
    }
  }

  function save() {
    if (!result || !selectedPantryId) {
      Alert.alert('Select a pantry', 'Choose which pantry to save this inventory to.');
      return;
    }
    replaceInventoryForPantry(
      selectedPantryId,
      result.categories.map((c) => ({ category: c.name, items: c.items }))
    );
    updatePantryTimestamp(selectedPantryId);
    invalidate();
    setStep('done');
  }

  function reset() {
    setStep('pick');
    setImageUri(null);
    setImageBase64(null);
    setResult(null);
    setSelectedPantryId(null);
  }

  return (
    <SafeAreaView style={styles.safe}>
      {step === 'analyzing' && (
        <LoadingOverlay
          message={`Analyzing with ${Platform.OS === 'web' ? 'Gemma4 via Ollama' : 'Gemma4 E2B via LiteRT-LM'}...\nThis may take a moment.`}
        />
      )}

      <View style={styles.header}>
        <Text style={styles.title}>Upload Stock</Text>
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
              Take or upload a photo of pantry shelves. Gemma4 will identify the available food items.
            </Text>
            <Pressable style={styles.primaryBtn} onPress={takePhoto}>
              <Ionicons name="camera" size={20} color={colors.surface} />
              <Text style={styles.primaryBtnText}>Take Photo</Text>
            </Pressable>
            <Pressable style={styles.secondaryBtn} onPress={pickFromLibrary}>
              <Ionicons name="images-outline" size={20} color={colors.primary} />
              <Text style={styles.secondaryBtnText}>Choose from Library</Text>
            </Pressable>
          </View>
        )}

        {(step === 'preview' || step === 'analyzing') && imageUri && (
          <View style={styles.previewContainer}>
            <Image source={{ uri: imageUri }} style={styles.preview} resizeMode="cover" />
            <Text style={styles.previewCaption}>
              Looks good? Tap below to analyze the pantry stock.
            </Text>
            <Pressable
              style={[styles.primaryBtn, step === 'analyzing' && styles.disabledBtn]}
              onPress={analyze}
              disabled={step === 'analyzing'}
            >
              <Ionicons name="sparkles" size={20} color={colors.surface} />
              <Text style={styles.primaryBtnText}>
                Analyze with {Platform.OS === 'web' ? 'Gemma4' : 'Gemma4 E2B'}
              </Text>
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
            {result.categories.map((cat) => (
              <View key={cat.name} style={styles.catCard}>
                <View style={styles.catHeader}>
                  <CategoryBadge category={cat.name} />
                  <Text style={styles.confidence}>{Math.round(cat.confidence * 100)}% confident</Text>
                </View>
                {cat.items.map((item) => (
                  <View key={item} style={styles.itemRow}>
                    <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
                    <Text style={styles.itemText}>{item}</Text>
                  </View>
                ))}
              </View>
            ))}

            <Text style={styles.sectionLabel}>Save to Pantry</Text>
            <View style={styles.pantryPicker}>
              {pantries.map((p) => (
                <Pressable
                  key={p.id}
                  style={[styles.pantryOption, selectedPantryId === p.id && styles.pantrySelected]}
                  onPress={() => setSelectedPantryId(p.id)}
                >
                  <Ionicons
                    name={selectedPantryId === p.id ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={selectedPantryId === p.id ? colors.primary : colors.textMuted}
                  />
                  <Text style={[styles.pantryOptionText, selectedPantryId === p.id && styles.pantryOptionSelected]}>
                    {p.name}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable style={styles.primaryBtn} onPress={save}>
              <Ionicons name="save-outline" size={20} color={colors.surface} />
              <Text style={styles.primaryBtnText}>Save Inventory</Text>
            </Pressable>
          </View>
        )}

        {step === 'done' && (
          <View style={styles.doneContainer}>
            <View style={styles.doneIcon}>
              <Ionicons name="checkmark-circle" size={72} color={colors.success} />
            </View>
            <Text style={styles.doneTitle}>Inventory Saved!</Text>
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  title: { fontSize: fontSize.xxl, fontWeight: fontWeight.bold, color: colors.text },
  resetBtn: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  resetText: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.medium },
  scroll: { flex: 1 },
  content: { padding: spacing.md, paddingBottom: spacing.xxl },

  pickContainer: { alignItems: 'center', paddingTop: spacing.xl },
  pickIllustration: {
    width: 120, height: 120, borderRadius: radii.xl,
    backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  pickTitle: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.text, marginBottom: spacing.sm },
  pickSubtitle: {
    fontSize: fontSize.md, color: colors.textSecondary, textAlign: 'center',
    lineHeight: 22, marginBottom: spacing.xl, paddingHorizontal: spacing.md,
  },

  primaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.primary, borderRadius: radii.full,
    paddingVertical: spacing.md, paddingHorizontal: spacing.xl,
    gap: spacing.sm, marginBottom: spacing.sm, width: '100%',
  },
  primaryBtnText: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.surface },
  secondaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.primaryLight, borderRadius: radii.full,
    paddingVertical: spacing.md, paddingHorizontal: spacing.xl,
    gap: spacing.sm, width: '100%',
    borderWidth: 1, borderColor: colors.primary,
  },
  secondaryBtnText: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.primary },
  disabledBtn: { opacity: 0.6 },

  previewContainer: { alignItems: 'center' },
  preview: { width: '100%', height: 260, borderRadius: radii.lg, marginBottom: spacing.md },
  previewCaption: { fontSize: fontSize.md, color: colors.textSecondary, textAlign: 'center', marginBottom: spacing.lg },

  reviewContainer: {},
  previewSmall: { width: '100%', height: 180, borderRadius: radii.lg, marginBottom: spacing.md },
  reviewCaption: { fontSize: fontSize.sm, color: colors.textSecondary, marginBottom: spacing.md, lineHeight: 20, fontStyle: 'italic' },
  sectionLabel: { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.text, marginBottom: spacing.sm, marginTop: spacing.md },
  catCard: {
    backgroundColor: colors.surface, borderRadius: radii.md, padding: spacing.md,
    marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border,
  },
  catHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  confidence: { fontSize: fontSize.xs, color: colors.textMuted },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  itemText: { fontSize: fontSize.md, color: colors.text },

  pantryPicker: { marginBottom: spacing.md },
  pantryOption: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    padding: spacing.md, backgroundColor: colors.surface,
    borderRadius: radii.md, marginBottom: spacing.xs,
    borderWidth: 1, borderColor: colors.border,
  },
  pantrySelected: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  pantryOptionText: { fontSize: fontSize.md, color: colors.text, flex: 1 },
  pantryOptionSelected: { color: colors.primary, fontWeight: fontWeight.semibold },

  doneContainer: { alignItems: 'center', paddingTop: spacing.xxl },
  doneIcon: { marginBottom: spacing.lg },
  doneTitle: { fontSize: fontSize.xxl, fontWeight: fontWeight.bold, color: colors.text, marginBottom: spacing.sm },
  doneSubtitle: {
    fontSize: fontSize.md, color: colors.textSecondary, textAlign: 'center',
    lineHeight: 22, marginBottom: spacing.xl, paddingHorizontal: spacing.md,
  },
});
