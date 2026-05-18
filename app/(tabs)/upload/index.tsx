import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  ImageSourcePropType,
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  ScrollView,
  Platform,
  Alert,
  Easing,
  Vibration,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { analyzeDonationImage, analyzeImage } from '../../../src/services/gemma4Mock';
import { usePantries } from '../../../src/hooks/usePantries';
import { replaceInventoryForPantry } from '../../../src/db/inventory';
import { updatePantryTimestamp } from '../../../src/db/pantries';
import CategoryBadge from '../../../src/components/CategoryBadge';
import { useAuthStore } from '../../../src/store/authStore';
import { useDonationFlowStore } from '../../../src/store/donationFlowStore';
import { colors, spacing, radii, fontSize, fontWeight, shadows } from '../../../src/theme';
import type { Gemma4Response } from '../../../src/types/gemma4';

type Step = 'pick' | 'preview' | 'analyzing' | 'review' | 'done';
type UploadMode = 'inventory' | 'donation' | 'completion';
const SCORE_PER_UPLOAD = 10;
const DONATION_COMPLETION_POINTS = 10;
const CONFETTI_COLORS = [
  colors.primary,
  colors.accent,
  colors.success,
  '#1A73E8',
  '#EC4899',
  '#F97316',
  '#7C3AED',
];
const ANALYSIS_STEPS = [
  'Preparing photo',
  'Reading shelf labels',
  'Finding food items',
  'Sorting categories',
  'Checking confidence',
];
let learnedAnalysisMs: number | null = null;

function getPlatformConstant(name: string): string {
  const constants = Platform.constants as Record<string, unknown> | undefined;
  const value = constants?.[name];
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function estimateAnalysisDurationMs(): number {
  if (learnedAnalysisMs) return learnedAnalysisMs;

  if (Platform.OS === 'ios') return 15000;
  if (Platform.OS !== 'android') return 20000;

  const model = getPlatformConstant('Model').toLowerCase();
  const manufacturer = getPlatformConstant('Manufacturer').toLowerCase();
  const release = Number(getPlatformConstant('Release').split('.')[0]);
  const hardware = `${manufacturer} ${model}`;

  if (
    /pixel\s(8|9)|galaxy\s?s2[3-9]|sm-s9|sm-s7|oneplus\s(11|12|13)/i.test(hardware) ||
    release >= 15
  ) {
    return 15000;
  }
  if (/pixel\s(6|7)|galaxy\s?s2[0-2]|sm-s9|sm-g99|oneplus\s(8|9|10)/i.test(hardware) || release >= 12) {
    return 22000;
  }
  return 32000;
}

function rememberAnalysisDuration(ms: number): void {
  learnedAnalysisMs = learnedAnalysisMs ? Math.round(learnedAnalysisMs * 0.65 + ms * 0.35) : ms;
}

function ConfettiBurst({ active }: { active: boolean }) {
  const { width, height } = Dimensions.get('window');
  const pieces = useMemo(
    () =>
      Array.from({ length: 46 }, (_, index) => ({
        id: index,
        left: (width * ((index * 37) % 100)) / 100,
        drift: ((index % 9) - 4) * 22,
        delay: (index % 12) * 34,
        color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
        size: 7 + (index % 4) * 2,
        startY: -28 - (index % 5) * 18,
        endY: height * (0.58 + (index % 6) * 0.045),
        rotate: index % 2 === 0 ? '540deg' : '-540deg',
      })),
    [height, width]
  );
  const animations = useRef(pieces.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    if (!active) {
      animations.forEach((value) => value.setValue(0));
      return;
    }

    Animated.stagger(
      12,
      animations.map((value, index) => {
        value.setValue(0);
        return Animated.timing(value, {
          toValue: 1,
          duration: 1450 + (index % 5) * 90,
          delay: pieces[index].delay,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: Platform.OS !== 'web',
        });
      })
    ).start();
  }, [active, animations, pieces]);

  if (!active) return null;

  return (
    <View style={styles.confettiLayer}>
      {pieces.map((piece, index) => {
        const progress = animations[index];
        return (
          <Animated.View
            key={piece.id}
            style={[
              styles.confettiPiece,
              {
                left: piece.left,
                width: piece.size,
                height: piece.size * 1.8,
                borderRadius: piece.size > 9 ? 2 : piece.size / 2,
                backgroundColor: piece.color,
                opacity: progress.interpolate({
                  inputRange: [0, 0.12, 0.78, 1],
                  outputRange: [0, 1, 1, 0],
                }),
                transform: [
                  {
                    translateX: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, piece.drift],
                    }),
                  },
                  {
                    translateY: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [piece.startY, piece.endY],
                    }),
                  },
                  {
                    rotate: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0deg', piece.rotate],
                    }),
                  },
                  {
                    scale: progress.interpolate({
                      inputRange: [0, 0.18, 1],
                      outputRange: [0.35, 1, 0.85],
                    }),
                  },
                ],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

function AnalysisOverlay({
  imageUri,
  estimatedMs,
  title = 'Analyzing pantry stock',
}: {
  imageUri: string | null;
  estimatedMs: number;
  title?: string;
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const progress = useRef(new Animated.Value(0.08)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const imageMotion = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const startedAt = Date.now();
    progress.setValue(0.08);
    const progressRun = Animated.timing(progress, {
      toValue: 0.95,
      duration: Math.max(estimatedMs * 1.5, 8000),
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 720,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 720,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    const spinLoop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 3200,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      })
    );
    const imageLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(imageMotion, {
          toValue: 1,
          duration: 3600,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(imageMotion, {
          toValue: 0,
          duration: 3600,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );

    progressRun.start();
    pulseLoop.start();
    spinLoop.start();
    imageLoop.start();
    const interval = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const expected = Math.max(estimatedMs, 8000);
      setElapsedMs(elapsed);
      setStepIndex(Math.min(Math.floor((elapsed / expected) * ANALYSIS_STEPS.length), ANALYSIS_STEPS.length - 1));
    }, 220);

    return () => {
      progressRun.stop();
      pulseLoop.stop();
      spinLoop.stop();
      imageLoop.stop();
      clearInterval(interval);
    };
  }, [estimatedMs, imageMotion, progress, pulse, spin]);

  const progressWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['8%', '92%'],
  });
  const pulseScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.08],
  });
  const pulseOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.7, 1],
  });
  const imageScale = imageMotion.interpolate({
    inputRange: [0, 1],
    outputRange: [1.02, 1.1],
  });
  const imageX = imageMotion.interpolate({
    inputRange: [0, 1],
    outputRange: [-8, 8],
  });
  const imageY = imageMotion.interpolate({
    inputRange: [0, 1],
    outputRange: [5, -5],
  });
  const shimmerX = imageMotion.interpolate({
    inputRange: [0, 1],
    outputRange: [-260, 260],
  });
  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const showTail = elapsedMs > estimatedMs;

  return (
    <View style={styles.analysisOverlay}>
      <View style={styles.analysisPanel}>
        <View style={styles.analysisPreview}>
          {imageUri ? (
            <Animated.Image
              source={{ uri: imageUri } as ImageSourcePropType}
              style={[
                styles.analysisImage,
                {
                  transform: [
                    { scale: imageScale },
                    { translateX: imageX },
                    { translateY: imageY },
                  ],
                },
              ]}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.analysisImageFallback} />
          )}
          <Animated.View
            style={[
              styles.shimmerBand,
              {
                opacity: pulseOpacity,
                transform: [{ translateX: shimmerX }, { rotate: '-18deg' }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.sparkBadge,
              {
                opacity: pulseOpacity,
                transform: [{ scale: pulseScale }, { rotate }],
              },
            ]}
          >
            <Ionicons name="sparkles" size={22} color={colors.surface} />
          </Animated.View>
        </View>

        <Text style={styles.analysisTitle}>{title}</Text>
        <Text style={styles.analysisSubtitle}>
          {showTail ? 'Finishing model pass' : ANALYSIS_STEPS[stepIndex]}
        </Text>

        <View style={styles.progressTrack}>
          <Animated.View style={[styles.progressFill, { width: progressWidth }]} />
        </View>

        <View style={styles.analysisSteps}>
          {ANALYSIS_STEPS.map((label, index) => {
            const isDone = index < stepIndex;
            const isActive = index === stepIndex;
            return (
              <View key={label} style={styles.analysisStepRow}>
                <View
                  style={[
                    styles.analysisStepIcon,
                    isDone && styles.analysisStepIconDone,
                    isActive && styles.analysisStepIconActive,
                  ]}
                >
                  <Ionicons
                    name={isDone ? 'checkmark' : isActive ? 'sparkles' : 'ellipse'}
                    size={isActive ? 12 : 10}
                    color={isDone || isActive ? colors.surface : colors.textMuted}
                  />
                </View>
                <Text
                  style={[
                    styles.analysisStepText,
                    isDone && styles.analysisStepTextDone,
                    isActive && styles.analysisStepTextActive,
                  ]}
                >
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

export default function UploadScreen() {
  const router = useRouter();
  const { mode, id, pantry, source, flow } = useLocalSearchParams<{
    mode?: string;
    id?: string;
    pantry?: string;
    source?: string;
    flow?: string;
  }>();
  const uploadMode: UploadMode =
    mode === 'donation' || mode === 'completion' ? mode : 'inventory';
  const flowKey = `${uploadMode}:${source ?? ''}:${id ?? ''}:${flow ?? ''}`;
  const [step, setStep] = useState<Step>('pick');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [result, setResult] = useState<Gemma4Response | null>(null);
  const [selectedPantryId, setSelectedPantryId] = useState<number | null>(null);
  const [scoreAwarded, setScoreAwarded] = useState(0);
  const [analysisEstimateMs, setAnalysisEstimateMs] = useState(() => estimateAnalysisDurationMs());
  const scoreAnim = useState(() => new Animated.Value(0))[0];
  const celebrationAnim = useState(() => new Animated.Value(0))[0];
  const autoLaunchRef = useRef(false);
  const activeFlowKeyRef = useRef(flowKey);
  const { pantries, invalidate } = usePantries();
  const currentUser = useAuthStore((s) => s.currentUser);
  const addScore = useAuthStore((s) => s.addScore);
  const setAnalysisResult = useDonationFlowStore((s) => s.setAnalysisResult);
  const setCompletionPhotoUri = useDonationFlowStore((s) => s.setCompletionPhotoUri);
  const isDonationMode = uploadMode === 'donation';
  const isCompletionMode = uploadMode === 'completion';
  const isInventoryMode = uploadMode === 'inventory';

  const copy = {
    eyebrow: isDonationMode || isCompletionMode ? 'Donation routing' : 'Restock the network',
    title: isDonationMode
      ? 'Add Donation Photo'
      : isCompletionMode
        ? 'Complete Donation'
        : 'Upload Stock',
    accountHint: isDonationMode
      ? 'Add a photo so we can match your donation with nearby pantry needs'
      : isCompletionMode
        ? 'Take or choose a pantry photo to finish your donation'
        : currentUser
          ? `Signed in as ${currentUser.name} - ${currentUser.score} pts`
          : 'Guest mode - sign in to earn score',
    pickTitle: isDonationMode
      ? 'Add a photo of your food donation'
      : isCompletionMode
        ? 'Add a pantry photo'
        : 'Photograph Pantry Stock',
    pickSubtitle: isDonationMode
      ? 'Take a new photo or choose one from your library. Gemma4 will detect the donation items.'
      : isCompletionMode
        ? 'Use the camera or choose a photo to record the pantry after your donation.'
        : 'Take or upload a shelf photo. Gemma4 identifies the available food items and organizes the stock list.',
    previewCaption: isDonationMode
      ? 'Looks good? Tap below to detect your donation items.'
      : isCompletionMode
        ? 'Looks good? Tap below to complete your donation.'
        : 'Looks good? Tap below to analyze the pantry stock.',
  };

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
    if (Platform.OS === 'web') {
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
      return;
    }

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
    const startedAt = Date.now();
    setAnalysisEstimateMs(estimateAnalysisDurationMs());
    setStep('analyzing');
    try {
      if (isDonationMode) {
        const res = await analyzeDonationImage(imageUri, imageBase64 ?? undefined);
        rememberAnalysisDuration(Date.now() - startedAt);
        setAnalysisResult(imageUri, res);
        setStep('pick');
        setImageUri(null);
        setImageBase64(null);
        router.push('/(tabs)/donate/recommendations' as never);
        return;
      }

      const res = await analyzeImage(imageUri, imageBase64 ?? undefined);
      rememberAnalysisDuration(Date.now() - startedAt);

      if (isCompletionMode) {
        const pantryId = Number(id);
        if (Number.isFinite(pantryId)) {
          replaceInventoryForPantry(
            pantryId,
            res.categories.map((category) => ({
              category: category.name,
              items: category.items,
            }))
          );
          updatePantryTimestamp(pantryId, res.fullnessPercent);
          invalidate();
        }

        const updatedUser = addScore(DONATION_COMPLETION_POINTS);
        setCompletionPhotoUri(imageUri);
        if (Platform.OS !== 'web') Vibration.vibrate(80);
        router.replace({
          pathname: '/(tabs)/donate/thanks',
          params: {
            pantry: pantry ?? '',
            points: String(DONATION_COMPLETION_POINTS),
            total: updatedUser?.score !== undefined ? String(updatedUser.score) : '',
            photoUri: imageUri,
          },
        } as never);
        return;
      }

      setResult(res);
      setStep('review');
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      console.warn('Food photo analysis failed', error);
      const message = detail.includes('Google Generative Language')
        ? 'Google API error'
        : detail || 'The model could not analyze this photo. Please try again.';
      Alert.alert('Analysis failed', message);
      setStep('preview');
    }
  }

  useEffect(() => {
    if (activeFlowKeyRef.current === flowKey) return;
    activeFlowKeyRef.current = flowKey;
    autoLaunchRef.current = false;
    setStep('pick');
    setImageUri(null);
    setImageBase64(null);
    setResult(null);
    setSelectedPantryId(null);
    setScoreAwarded(0);
    scoreAnim.setValue(0);
    celebrationAnim.setValue(0);
  }, [celebrationAnim, flowKey, scoreAnim]);

  useEffect(() => {
    if (autoLaunchRef.current || step !== 'pick') return;
    if (source !== 'take' && source !== 'upload') return;

    autoLaunchRef.current = true;
    if (source === 'take') {
      void takePhoto();
    } else {
      void pickFromLibrary();
    }
  }, [source, step]);

  function save() {
    if (!result || !selectedPantryId) {
      Alert.alert('Select a pantry', 'Choose which pantry to save this inventory to.');
      return;
    }
    replaceInventoryForPantry(
      selectedPantryId,
      result.categories.map((c) => ({ category: c.name, items: c.items }))
    );
    updatePantryTimestamp(selectedPantryId, result.fullnessPercent);
    invalidate();
    if (Platform.OS !== 'web') Vibration.vibrate([0, 45, 35, 65]);
    celebrationAnim.setValue(0);
    Animated.sequence([
      Animated.timing(celebrationAnim, {
        toValue: 1,
        duration: 520,
        easing: Easing.out(Easing.back(1.45)),
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(celebrationAnim, {
        toValue: 0.92,
        duration: 150,
        easing: Easing.out(Easing.quad),
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.spring(celebrationAnim, {
        toValue: 1,
        friction: 4,
        tension: 130,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start();
    if (currentUser) {
      addScore(SCORE_PER_UPLOAD);
      setScoreAwarded(SCORE_PER_UPLOAD);
      scoreAnim.setValue(0);
      Animated.spring(scoreAnim, {
        toValue: 1,
        friction: 5,
        tension: 90,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    } else {
      setScoreAwarded(0);
    }
    setStep('done');
  }

  function reset() {
    setStep('pick');
    setImageUri(null);
    setImageBase64(null);
    setResult(null);
    setSelectedPantryId(null);
    setScoreAwarded(0);
    scoreAnim.setValue(0);
    celebrationAnim.setValue(0);
  }

  const scoreScale = scoreAnim.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [0.7, 1.16, 1],
  });
  const scoreTranslate = scoreAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [18, 0],
  });
  const scoreOpacity = scoreAnim.interpolate({
    inputRange: [0, 0.2, 1],
    outputRange: [0, 1, 1],
  });
  const celebrationScale = celebrationAnim.interpolate({
    inputRange: [0, 0.65, 1],
    outputRange: [0.72, 1.14, 1],
  });
  const celebrationLift = celebrationAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [26, 0],
  });
  const celebrationOpacity = celebrationAnim.interpolate({
    inputRange: [0, 0.14, 1],
    outputRange: [0, 1, 1],
  });

  return (
    <SafeAreaView style={styles.safe}>
      <ConfettiBurst active={step === 'done'} />
      {step === 'analyzing' && (
        <AnalysisOverlay
          imageUri={imageUri}
          estimatedMs={analysisEstimateMs}
          title={isDonationMode ? 'Analyzing your donation' : 'Analyzing pantry stock'}
        />
      )}

      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>{copy.eyebrow}</Text>
          <Text style={styles.title}>{copy.title}</Text>
          <Text style={styles.accountHint}>
            {copy.accountHint}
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
            <Text style={styles.pickTitle}>{copy.pickTitle}</Text>
            <Text style={styles.pickSubtitle}>
              {copy.pickSubtitle}
            </Text>
            <Pressable style={styles.primaryBtn} onPress={takePhoto}>
              <Ionicons name="camera" size={20} color={colors.surface} />
              <Text style={styles.primaryBtnText}>Take Photo</Text>
            </Pressable>
            <Pressable style={styles.secondaryBtn} onPress={pickFromLibrary}>
              <Ionicons name="images-outline" size={20} color={colors.primary} />
              <Text style={styles.secondaryBtnText}>Upload Photo</Text>
            </Pressable>
          </View>
        )}

        {(step === 'preview' || step === 'analyzing') && imageUri && (
          <View style={styles.previewContainer}>
            <Image source={{ uri: imageUri }} style={styles.preview} resizeMode="cover" />
            <Text style={styles.previewCaption}>
              {copy.previewCaption}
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

        {isInventoryMode && step === 'review' && result && (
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
            <Animated.View
              style={[
                styles.doneIcon,
                {
                  opacity: celebrationOpacity,
                  transform: [{ scale: celebrationScale }, { translateY: celebrationLift }],
                },
              ]}
            >
              <Ionicons
                name={scoreAwarded > 0 ? 'trophy' : 'checkmark-circle'}
                size={72}
                color={scoreAwarded > 0 ? colors.accent : colors.success}
              />
            </Animated.View>
            <Text style={styles.doneTitle}>Inventory Saved!</Text>
            {scoreAwarded > 0 && currentUser ? (
              <Animated.View
                style={[
                  styles.scoreAward,
                  {
                    opacity: scoreOpacity,
                    transform: [{ scale: scoreScale }, { translateY: scoreTranslate }],
                  },
                ]}
              >
                <Ionicons name="sparkles" size={18} color={colors.warning} />
                <Text style={styles.scoreAwardText}>+{scoreAwarded} points</Text>
                <Text style={styles.scoreTotalText}>{currentUser.score} total</Text>
              </Animated.View>
            ) : (
              <Animated.View
                style={[
                  styles.guestAward,
                  {
                    opacity: celebrationOpacity,
                    transform: [{ scale: celebrationScale }, { translateY: celebrationLift }],
                  },
                ]}
              >
                <Ionicons name="person-circle-outline" size={18} color={colors.textMuted} />
                <Text style={styles.guestAwardText}>Sign in from Account to earn points on uploads.</Text>
              </Animated.View>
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
  confettiLayer: {
    ...StyleSheet.absoluteFillObject,
    pointerEvents: 'none',
    zIndex: 50,
    elevation: 50,
  },
  confettiPiece: {
    position: 'absolute',
    top: 0,
  },
  analysisOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: spacing.md,
    zIndex: 100,
    elevation: 100,
  },
  analysisPanel: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    maxWidth: 420,
    padding: spacing.lg,
    width: '100%',
    ...shadows.lg,
  },
  analysisPreview: {
    borderRadius: radii.lg,
    height: 184,
    marginBottom: spacing.md,
    overflow: 'hidden',
    width: '100%',
  },
  analysisImage: {
    height: '100%',
    width: '100%',
  },
  analysisImageFallback: {
    backgroundColor: colors.primaryLight,
    height: '100%',
    width: '100%',
  },
  shimmerBand: {
    backgroundColor: 'rgba(255,255,255,0.28)',
    height: 260,
    position: 'absolute',
    top: -34,
    width: 74,
  },
  sparkBadge: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderColor: colors.surface,
    borderRadius: radii.full,
    borderWidth: 3,
    height: 48,
    justifyContent: 'center',
    position: 'absolute',
    right: spacing.md,
    top: spacing.md,
    width: 48,
  },
  analysisTitle: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    marginBottom: spacing.xs,
    textAlign: 'center',
  },
  analysisSubtitle: {
    color: colors.primary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  progressTrack: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.full,
    height: 12,
    marginBottom: spacing.md,
    overflow: 'hidden',
    width: '100%',
  },
  progressFill: {
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    height: '100%',
  },
  analysisSteps: {
    alignSelf: 'stretch',
    gap: spacing.sm,
  },
  analysisStepRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  analysisStepIcon: {
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.full,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  analysisStepIconDone: {
    backgroundColor: colors.success,
  },
  analysisStepIconActive: {
    backgroundColor: colors.accent,
  },
  analysisStepText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  analysisStepTextDone: {
    color: colors.textSecondary,
  },
  analysisStepTextActive: {
    color: colors.text,
    fontWeight: fontWeight.bold,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    textTransform: 'uppercase',
  },
  title: { fontSize: fontSize.xxxl, fontWeight: fontWeight.bold, color: colors.text },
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
  resetText: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.medium },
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
    width: 120, height: 120, borderRadius: radii.xl,
    backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center',
    marginBottom: spacing.lg,
    ...shadows.sm,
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
    ...shadows.sm,
  },
  primaryBtnText: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.surface },
  secondaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.surfaceTint, borderRadius: radii.full,
    paddingVertical: spacing.md, paddingHorizontal: spacing.xl,
    gap: spacing.sm, width: '100%',
    borderWidth: 1, borderColor: colors.primary,
  },
  secondaryBtnText: { fontSize: fontSize.md, fontWeight: fontWeight.semibold, color: colors.primary },
  disabledBtn: { opacity: 0.6 },

  previewContainer: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.md,
    ...shadows.md,
  },
  preview: { width: '100%', height: 260, borderRadius: radii.lg, marginBottom: spacing.md },
  previewCaption: { fontSize: fontSize.md, color: colors.textSecondary, textAlign: 'center', marginBottom: spacing.lg },

  reviewContainer: {},
  previewSmall: { width: '100%', height: 180, borderRadius: radii.lg, marginBottom: spacing.md },
  reviewCaption: { fontSize: fontSize.sm, color: colors.textSecondary, marginBottom: spacing.md, lineHeight: 20, fontStyle: 'italic' },
  sectionLabel: { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.text, marginBottom: spacing.sm, marginTop: spacing.md },
  catCard: {
    backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.md,
    marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border,
    ...shadows.sm,
  },
  catHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  confidence: { fontSize: fontSize.xs, color: colors.textMuted },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  itemText: { fontSize: fontSize.md, color: colors.text },

  pantryPicker: { marginBottom: spacing.md },
  pantryOption: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    padding: spacing.md, backgroundColor: colors.surface,
    borderRadius: radii.lg, marginBottom: spacing.xs,
    borderWidth: 1, borderColor: colors.border,
    ...shadows.sm,
  },
  pantrySelected: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  pantryOptionText: { fontSize: fontSize.md, color: colors.text, flex: 1 },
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
  doneIcon: { marginBottom: spacing.lg },
  doneTitle: { fontSize: fontSize.xxl, fontWeight: fontWeight.bold, color: colors.text, marginBottom: spacing.sm },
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
    fontSize: fontSize.md, color: colors.textSecondary, textAlign: 'center',
    lineHeight: 22, marginBottom: spacing.xl, paddingHorizontal: spacing.md,
  },
});
