import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  View,
  Text,
  FlatList,
  Platform,
  StyleSheet,
  Pressable,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { getPantryByIdWithSource, updatePantryTimestamp } from '../../../src/db/pantries';
import { replaceInventoryForPantry } from '../../../src/db/inventory';
import { saveModelScanLog } from '../../../src/db/modelScanLogs';
import { getLatestPantryPhoto, savePantryPhoto, type PantryPhotoRecord } from '../../../src/db/photos';
import { submitPhotoReport } from '../../../src/db/photoReports';
import { isPhotoReported, markPhotoReported, reportedPhotoKey } from '../../../src/db/reportedPhotos';
import { useInventory } from '../../../src/hooks/useInventory';
import { useLocation } from '../../../src/hooks/useLocation';
import CategoryBadge from '../../../src/components/CategoryBadge';
import PantryFullnessMeter from '../../../src/components/PantryFullnessMeter';
import TermsGate from '../../../src/components/TermsGate';
import FoodPhotoAnalysisOverlay, {
  estimateAnalysisDurationMs,
  rememberAnalysisDuration,
} from '../../../src/components/FoodPhotoAnalysisOverlay';
import { analyzeImage } from '../../../src/services/gemma4Mock';
import { chooseDirectionsAppForPantry } from '../../../src/utils/directions';
import { pantryHoursLabel } from '../../../src/utils/pantryHours';
import { cachedDataLabel } from '../../../src/utils/cacheStatus';
import {
  trackPantryBackClicked,
  trackPantryDetailScrolledBottom,
  trackPantryDirectionsClicked,
  trackPantryPhotoAction,
  trackPantryViewed,
} from '../../../src/analytics/pantryEvents';
import { useAuthStore } from '../../../src/store/authStore';
import { useAuthRequiredModalStore } from '../../../src/store/authRequiredModalStore';
import { useLegalConsentStore } from '../../../src/store/legalConsentStore';
import { colors, spacing, radii, fontSize, fontWeight, shadows } from '../../../src/theme';
import type { InventoryCategory, Pantry } from '../../../src/types/pantry';

function timeAgo(isoString: string): string {
  const timestamp = new Date(isoString).getTime();
  if (!Number.isFinite(timestamp)) return 'Updated recently';
  const diff = Date.now() - timestamp;
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `Updated ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Updated ${hrs}h ago`;
  return `Updated ${Math.floor(hrs / 24)}d ago`;
}

function formatDistance(km: number): string {
  const miles = km * 0.621371;
  if (miles < 0.1) return `${Math.round(miles * 5280)} ft away`;
  return `${miles.toFixed(1)} mi away`;
}

function InventorySection({ inv }: { inv: InventoryCategory }) {
  const [expanded, setExpanded] = useState(true);
  return (
    <Pressable onPress={() => setExpanded((e) => !e)} style={styles.section}>
      <View style={styles.sectionHeader}>
        <CategoryBadge category={inv.category} />
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={colors.textMuted}
        />
      </View>
      {expanded && (
        <View style={styles.itemList}>
          {inv.items.map((item) => (
            <View key={item} style={styles.itemRow}>
              <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
              <Text style={styles.itemText}>{item}</Text>
            </View>
          ))}
        </View>
      )}
    </Pressable>
  );
}

export default function PantryDetailScreen() {
  const { id, donation, food } = useLocalSearchParams<{
    id: string;
    donation?: string;
    food?: string;
  }>();
  const router = useRouter();
  const pantryId = id ?? '';
  const [pantry, setPantry] = useState<Pantry | null>(null);
  const [loadingPantry, setLoadingPantry] = useState(true);
  const [pantryCacheFallback, setPantryCacheFallback] = useState(false);
  const [pantryCachedAt, setPantryCachedAt] = useState<string | undefined>();
  const [analysisImageUri, setAnalysisImageUri] = useState<string | null>(null);
  const [analysisEstimateMs, setAnalysisEstimateMs] = useState(() => estimateAnalysisDurationMs());
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [latestPhoto, setLatestPhoto] = useState<PantryPhotoRecord | null>(null);
  const [photoExpanded, setPhotoExpanded] = useState(false);
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportConfirmVisible, setReportConfirmVisible] = useState(false);
  const [reportSuccessVisible, setReportSuccessVisible] = useState(false);
  const [reportedPhotoKeys, setReportedPhotoKeys] = useState<Set<string>>(() => new Set());
  const [pendingTermsPhotoAction, setPendingTermsPhotoAction] = useState<'take' | 'choose' | null>(null);
  const trackedBottomRef = useRef(false);
  const trackedPantryViewRef = useRef<string | null>(null);
  const {
    inventory,
    invalidate,
    isCacheFallback: inventoryCacheFallback,
    cachedAt: inventoryCachedAt,
  } = useInventory(pantryId);
  const { getDistance } = useLocation();
  const currentUser = useAuthStore((s) => s.currentUser);
  const openAuthRequired = useAuthRequiredModalStore((s) => s.open);
  const hasAcceptedCurrentTerms = useLegalConsentStore((s) => s.hasAcceptedCurrentTerms);
  const isDonationMode = donation === '1';
  const donationFood = food?.trim() || 'food';
  const analyticsSource = isDonationMode ? 'donation_detail' : 'pantry_detail';

  useEffect(() => {
    let cancelled = false;
    if (!pantryId) {
      setPantry(null);
      setPantryCacheFallback(false);
      setPantryCachedAt(undefined);
      setLoadingPantry(false);
      return () => {
        cancelled = true;
      };
    }
    setLoadingPantry(true);
    getPantryByIdWithSource(pantryId)
      .then((result) => {
        if (!cancelled) {
          setPantry(result.data);
          setPantryCacheFallback(result.source === 'cache');
          setPantryCachedAt(result.cachedAt);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPantry(null);
          setPantryCacheFallback(false);
          setPantryCachedAt(undefined);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPantry(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pantryId]);

  useEffect(() => {
    let cancelled = false;
    if (!pantryId) {
      setLatestPhoto(null);
      return () => {
        cancelled = true;
      };
    }

    if (loadingPantry) {
      return () => {
        cancelled = true;
      };
    }

    if (pantry?.latestPhoto?.downloadUrl) {
      setLatestPhoto({
        id: 'latest',
        storagePath: pantry.latestPhoto.storagePath,
        downloadUrl: pantry.latestPhoto.downloadUrl,
        createdAt: pantry.latestPhoto.createdAt,
        analysisMode: pantry.latestPhoto.analysisMode as PantryPhotoRecord['analysisMode'],
      });
      return () => {
        cancelled = true;
      };
    }

    getLatestPantryPhoto(pantryId)
      .then((photo) => {
        if (!cancelled) setLatestPhoto(photo);
      })
      .catch(() => {
        if (!cancelled) setLatestPhoto(null);
      });

    return () => {
      cancelled = true;
    };
  }, [loadingPantry, pantry?.latestPhoto?.downloadUrl, pantryId]);

  useEffect(() => {
    let cancelled = false;
    const key = pantry && latestPhoto
      ? reportedPhotoKey({
          pantryId: pantry.id,
          photoId: latestPhoto.id,
          photoStoragePath: latestPhoto.storagePath,
          photoDownloadUrl: latestPhoto.downloadUrl,
        })
      : null;

    if (!key) return () => {
      cancelled = true;
    };

    isPhotoReported(key)
      .then((reported) => {
        if (!cancelled && reported) {
          setReportedPhotoKeys((current) => new Set(current).add(key));
        }
      })
      .catch(() => {
        // Local cache failures should not prevent reporting.
      });

    return () => {
      cancelled = true;
    };
  }, [pantry?.id, latestPhoto?.id, latestPhoto?.storagePath, latestPhoto?.downloadUrl]);

  useEffect(() => {
    if (!pantry || trackedPantryViewRef.current === pantry.id) return;
    trackedPantryViewRef.current = pantry.id;
    void trackPantryViewed(pantry, analyticsSource);
  }, [analyticsSource, pantry]);

  if (!pantry) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.error}>{loadingPantry ? 'Loading pantry...' : 'Pantry not found.'}</Text>
      </SafeAreaView>
    );
  }

  const distance = getDistance(pantry.lat, pantry.lng);
  const showCacheNotice = pantryCacheFallback || inventoryCacheFallback;
  const cacheNoticeAt = inventoryCachedAt ?? pantryCachedAt;
  const latestPhotoKey = latestPhoto
    ? reportedPhotoKey({
        pantryId: pantry.id,
        photoId: latestPhoto.id,
        photoStoragePath: latestPhoto.storagePath,
        photoDownloadUrl: latestPhoto.downloadUrl,
      })
    : null;
  const latestPhotoReported = latestPhotoKey ? reportedPhotoKeys.has(latestPhotoKey) : false;

  function openDirections() {
    void trackPantryDirectionsClicked(pantry!, analyticsSource);
    void chooseDirectionsAppForPantry(pantry!);
  }

  function goBack() {
    void trackPantryBackClicked(pantry!, analyticsSource);
    router.back();
  }

  async function analyzeAndSavePantryPhoto(
    imageUri: string,
    kind: 'take' | 'upload',
    base64?: string | null
  ) {
    if (!pantry) return;
    if (!currentUser) {
      openAuthRequired();
      return;
    }
    const startedAt = Date.now();
    setAnalysisImageUri(imageUri);
    setAnalysisEstimateMs(estimateAnalysisDurationMs());
    setIsAnalyzing(true);
    try {
      const result = await analyzeImage(imageUri, base64 ?? undefined);
      await saveModelScanLog({
        mode: 'inventory',
        kind,
        result,
        sourceScreen: 'pantry_detail',
        pantryId: pantry.id,
        pantryName: pantry.name,
      }).catch((error) => {
        console.warn('Failed to save model scan log', error);
      });
      rememberAnalysisDuration(Date.now() - startedAt);
      const photo = await savePantryPhoto({
        pantryId: pantry.id,
        imageUri,
        mode: 'inventory',
        fullnessPercent: result.fullnessPercent,
        analysis: result,
      });
      await replaceInventoryForPantry(
        pantry.id,
        result.categories.map((category) => ({
          category: category.name,
          items: category.items,
        })),
        photo.id
      );
      await updatePantryTimestamp(pantry.id, result.fullnessPercent);
      setLatestPhoto(photo);
      setPhotoExpanded(false);
      invalidate();
      Alert.alert('Pantry updated', 'The model analyzed the photo and refreshed the available stock list.');
    } catch {
      Alert.alert('Analysis failed', 'The model could not analyze this pantry photo. Please try another photo.');
    } finally {
      setIsAnalyzing(false);
      setAnalysisImageUri(null);
    }
  }

  async function takePantryPhoto() {
    if (!pantry) return;
    if (!currentUser) {
      openAuthRequired();
      return;
    }
    if (!hasAcceptedCurrentTerms()) {
      setPendingTermsPhotoAction('take');
      return;
    }
    void trackPantryPhotoAction(pantry, analyticsSource, 'take_photo');
    if (Platform.OS === 'web') {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        base64: true,
      });
      if (!res.canceled && res.assets[0]) {
        await analyzeAndSavePantryPhoto(res.assets[0].uri, 'upload', res.assets[0].base64);
      }
      return;
    }

    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow camera access to upload pantry photos.');
      return;
    }

    const res = await ImagePicker.launchCameraAsync({ quality: 0.8, base64: true });
    if (!res.canceled && res.assets[0]) {
      await analyzeAndSavePantryPhoto(res.assets[0].uri, 'take', res.assets[0].base64);
    }
  }

  async function choosePantryPhoto() {
    if (!pantry) return;
    if (!currentUser) {
      openAuthRequired();
      return;
    }
    if (!hasAcceptedCurrentTerms()) {
      setPendingTermsPhotoAction('choose');
      return;
    }
    void trackPantryPhotoAction(pantry, analyticsSource, 'upload_photo');
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow photo access to upload pantry photos.');
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      base64: true,
    });
    if (!res.canceled && res.assets[0]) {
      await analyzeAndSavePantryPhoto(res.assets[0].uri, 'upload', res.assets[0].base64);
    }
  }

  function openDonationPhotoStep() {
    if (!pantry) return;
    router.push({
      pathname: '/(tabs)/donate/complete-photo',
      params: {
        id: String(pantry.id),
        pantry: pantry.name,
        food: donationFood,
      },
    } as never);
  }

  async function submitLatestPhotoReport() {
    if (!pantry || !latestPhoto || isSubmittingReport) return;
    const photoKey = reportedPhotoKey({
      pantryId: pantry.id,
      photoId: latestPhoto.id,
      photoStoragePath: latestPhoto.storagePath,
      photoDownloadUrl: latestPhoto.downloadUrl,
    });
    setIsSubmittingReport(true);
    try {
      await submitPhotoReport({
        pantryId: pantry.id,
        pantryName: pantry.name,
        pantryAddress: pantry.address,
        photoId: latestPhoto.id,
        photoStoragePath: latestPhoto.storagePath,
        photoDownloadUrl: latestPhoto.downloadUrl,
        photoCreatedAt: latestPhoto.createdAt ?? null,
        photoAnalysisMode: latestPhoto.analysisMode ?? null,
      });
      await markPhotoReported({
        photoKey,
        pantryId: pantry.id,
        photoId: latestPhoto.id,
        photoStoragePath: latestPhoto.storagePath,
        photoDownloadUrl: latestPhoto.downloadUrl,
      });
      setReportedPhotoKeys((current) => new Set(current).add(photoKey));
      setReportConfirmVisible(false);
      setReportSuccessVisible(true);
    } catch {
      Alert.alert('Report failed', 'We could not send this report. Please try again.');
    } finally {
      setIsSubmittingReport(false);
    }
  }

  function confirmLatestPhotoReport() {
    if (!pantry || !latestPhoto || isSubmittingReport || latestPhotoReported) return;
    void trackPantryPhotoAction(pantry, analyticsSource, 'report_photo');
    setReportConfirmVisible(true);
  }

  function continuePhotoActionAfterTerms() {
    const action = pendingTermsPhotoAction;
    setPendingTermsPhotoAction(null);
    if (action === 'take') void takePantryPhoto();
    if (action === 'choose') void choosePantryPhoto();
  }

  return (
    <SafeAreaView style={styles.safe}>
      <TermsGate
        visible={pendingTermsPhotoAction !== null}
        onAccepted={continuePhotoActionAfterTerms}
        onCancel={() => setPendingTermsPhotoAction(null)}
      />
      {isAnalyzing && (
        <FoodPhotoAnalysisOverlay imageUri={analysisImageUri} estimatedMs={analysisEstimateMs} />
      )}
      <Modal
        animationType="fade"
        transparent
        visible={reportConfirmVisible}
        onRequestClose={() => {
          if (!isSubmittingReport) setReportConfirmVisible(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.reportModal}>
            <View style={styles.reportModalIcon}>
              <Ionicons name="flag-outline" size={22} color={colors.error} />
            </View>
            <Text style={styles.reportModalTitle}>Report this photo?</Text>
            <Text style={styles.reportModalBody}>
              Send this pantry photo to our team for review if it is inappropriate or unsafe.
            </Text>
            <View style={styles.reportModalActions}>
              <Pressable
                disabled={isSubmittingReport}
                style={[styles.reportModalCancel, isSubmittingReport && styles.reportModalDisabled]}
                onPress={() => setReportConfirmVisible(false)}
              >
                <Text style={styles.reportModalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                disabled={isSubmittingReport}
                style={[styles.reportModalSubmit, isSubmittingReport && styles.reportModalDisabled]}
                onPress={() => void submitLatestPhotoReport()}
              >
                <Text style={styles.reportModalSubmitText}>
                  {isSubmittingReport ? 'Sending...' : 'Submit Report'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        animationType="fade"
        transparent
        visible={reportSuccessVisible}
        onRequestClose={() => setReportSuccessVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.reportModal}>
            <View style={styles.reportSuccessIcon}>
              <Ionicons name="checkmark-circle-outline" size={24} color={colors.primary} />
            </View>
            <Text style={styles.reportModalTitle}>Report submitted</Text>
            <Text style={styles.reportModalBody}>
              Thanks. We saved this report and will review the pantry photo.
            </Text>
            <Pressable style={styles.reportModalDone} onPress={() => setReportSuccessVisible(false)}>
              <Text style={styles.reportModalSubmitText}>Done</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <View style={styles.topBar}>
        <Pressable onPress={goBack} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={400}
        onScroll={({ nativeEvent }) => {
          if (trackedBottomRef.current) return;
          const distanceFromBottom =
            nativeEvent.layoutMeasurement.height + nativeEvent.contentOffset.y - nativeEvent.contentSize.height;
          if (distanceFromBottom < -48) return;
          trackedBottomRef.current = true;
          void trackPantryDetailScrolledBottom(pantry, analyticsSource);
        }}
      >
        {isDonationMode && (
          <View style={styles.donationContextCard}>
            <Text style={styles.donationContextText}>
              Donating {donationFood} to {pantry.name}
            </Text>
          </View>
        )}
        <View style={styles.heroCard}>
          <View style={styles.heroIcon}>
            <Ionicons name="storefront" size={36} color={colors.primary} />
          </View>
          <Text style={styles.heroName}>{pantry.name}</Text>
          <Text style={styles.heroAddress}>{pantry.address}</Text>
          {!isDonationMode && pantry.description ? (
            <Text style={styles.heroDesc}>{pantry.description}</Text>
          ) : null}
          {!isDonationMode && latestPhoto ? (
            <View
              style={[styles.latestPhotoWrap, photoExpanded && styles.latestPhotoWrapExpanded]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: photoExpanded }}
                style={[styles.latestPhotoMain, photoExpanded && styles.latestPhotoMainExpanded]}
                onPress={() => setPhotoExpanded((expanded) => !expanded)}
              >
                <Image
                  source={{ uri: latestPhoto.downloadUrl }}
                  style={photoExpanded ? styles.latestPhotoExpanded : styles.latestPhotoThumb}
                  resizeMode="cover"
                />
                <View style={styles.latestPhotoTextWrap}>
                  <Text style={styles.latestPhotoLabel}>Latest pantry photo</Text>
                  <Text style={styles.latestPhotoMeta}>
                    {latestPhoto.createdAt ? timeAgo(latestPhoto.createdAt) : 'Recently uploaded'}
                  </Text>
                </View>
                <Ionicons
                  name={photoExpanded ? 'chevron-up' : 'expand-outline'}
                  size={18}
                  color={colors.primary}
                />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={latestPhotoReported ? 'Photo already reported' : 'Report inappropriate photo'}
                disabled={isSubmittingReport || latestPhotoReported}
                hitSlop={8}
                style={[
                  styles.reportPhotoBtn,
                  (isSubmittingReport || latestPhotoReported) && styles.reportPhotoBtnDisabled,
                  latestPhotoReported && styles.reportPhotoBtnReported,
                ]}
                onPress={confirmLatestPhotoReport}
              >
                <Ionicons
                  name={latestPhotoReported ? 'checkmark-circle-outline' : 'flag-outline'}
                  size={16}
                  color={latestPhotoReported ? colors.primary : colors.error}
                />
                <Text style={[styles.reportPhotoText, latestPhotoReported && styles.reportPhotoTextReported]}>
                  {latestPhotoReported ? 'Reported' : isSubmittingReport ? 'Reporting' : 'Report'}
                </Text>
              </Pressable>
            </View>
          ) : null}
          <View style={styles.metaRow}>
            <View style={styles.metaItem}>
              <Ionicons name="navigate-outline" size={14} color={colors.textMuted} />
              <Text style={styles.metaText}>{formatDistance(distance)}</Text>
            </View>
            <View style={styles.metaItem}>
              <Ionicons name="time-outline" size={14} color={colors.textMuted} />
              <Text style={styles.metaText}>{timeAgo(pantry.lastUpdated)}</Text>
            </View>
            <View style={styles.metaItem}>
              <Ionicons name="time-outline" size={14} color={colors.textMuted} />
              <Text style={styles.metaText}>{pantryHoursLabel(pantry.hoursType)}</Text>
            </View>
          </View>
          <PantryFullnessMeter percent={pantry.fullnessPercent} />
          {isDonationMode ? (
            <View style={styles.donationActions}>
              <Pressable style={styles.donationDirectionsBtn} onPress={openDirections}>
                <Ionicons name="navigate" size={16} color={colors.surface} />
                <Text style={styles.directionsBtnText}>Directions</Text>
              </Pressable>
              <Pressable style={styles.donationCompleteBtn} onPress={openDonationPhotoStep}>
                <LinearGradient
                  colors={[colors.sky, colors.plum]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.donationCompleteGradient}
                >
                  <Text style={styles.donationCompleteText}>Donation complete</Text>
                </LinearGradient>
              </Pressable>
            </View>
          ) : (
            <>
              <Pressable style={styles.directionsBtn} onPress={openDirections}>
                <Ionicons name="navigate" size={16} color={colors.surface} />
                <Text style={styles.directionsBtnText}>Directions</Text>
              </Pressable>
              <View style={styles.photoActions}>
                <Pressable style={styles.photoBtn} onPress={takePantryPhoto}>
                  <Ionicons name="camera" size={16} color={colors.primary} />
                  <Text style={styles.photoBtnText}>Take Photo</Text>
                </Pressable>
                <Pressable style={styles.photoBtn} onPress={choosePantryPhoto}>
                  <Ionicons name="images-outline" size={16} color={colors.primary} />
                  <Text style={styles.photoBtnText}>Upload Photo</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>

        {showCacheNotice && (
          <Text style={styles.cacheNotice}>{cachedDataLabel(cacheNoticeAt)}</Text>
        )}

        <Text style={styles.sectionTitle}>Available Stock</Text>
        {inventory.length === 0 ? (
          <Text style={styles.noStock}>No inventory recorded yet.</Text>
        ) : (
          inventory.map((inv) => <InventorySection key={inv.id} inv={inv} />)
        )}
        <View style={{ height: 220 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  topBar: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: colors.border,
    borderWidth: 1,
    ...shadows.sm,
  },
  donationContextCard: {
    backgroundColor: '#EAF3FF',
    borderColor: '#B8D8FF',
    borderRadius: radii.lg,
    borderWidth: 1,
    marginBottom: spacing.md,
    marginHorizontal: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  donationContextText: {
    color: '#1558A8',
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    lineHeight: 20,
    textAlign: 'center',
  },
  heroCard: {
    backgroundColor: colors.surface,
    marginHorizontal: spacing.md,
    borderRadius: radii.xl,
    padding: spacing.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
    ...shadows.md,
  },
  heroIcon: {
    width: 72,
    height: 72,
    borderRadius: radii.xl,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  heroName: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    color: colors.text,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  heroAddress: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  heroDesc: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.md,
    lineHeight: 20,
  },
  latestPhotoWrap: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderRadius: radii.lg,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
    padding: spacing.sm,
  },
  latestPhotoWrapExpanded: {
    alignItems: 'stretch',
    flexDirection: 'column',
  },
  latestPhotoMain: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    minWidth: 0,
  },
  latestPhotoMainExpanded: {
    alignItems: 'stretch',
    alignSelf: 'stretch',
    flexDirection: 'column',
  },
  latestPhotoThumb: {
    borderRadius: radii.md,
    height: 64,
    width: 86,
  },
  latestPhotoExpanded: {
    alignSelf: 'stretch',
    borderRadius: radii.md,
    height: 240,
    width: '100%',
  },
  latestPhotoTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  latestPhotoLabel: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  latestPhotoMeta: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: 2,
  },
  reportPhotoBtn: {
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderRadius: radii.full,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs + 1,
  },
  reportPhotoBtnDisabled: {
    opacity: 0.6,
  },
  reportPhotoBtnReported: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primarySoft,
  },
  reportPhotoText: {
    color: colors.error,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
  reportPhotoTextReported: {
    color: colors.primary,
  },
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: colors.overlay,
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  reportModal: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.lg,
    borderWidth: 1,
    maxWidth: 420,
    padding: spacing.lg,
    width: '100%',
    ...shadows.lg,
  },
  reportModalIcon: {
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderRadius: radii.full,
    height: 44,
    justifyContent: 'center',
    marginBottom: spacing.md,
    width: 44,
  },
  reportSuccessIcon: {
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: radii.full,
    height: 44,
    justifyContent: 'center',
    marginBottom: spacing.md,
    width: 44,
  },
  reportModalTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  reportModalBody: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
    lineHeight: 21,
    marginBottom: spacing.lg,
    textAlign: 'center',
  },
  reportModalActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    width: '100%',
  },
  reportModalCancel: {
    alignItems: 'center',
    backgroundColor: colors.surfaceTint,
    borderColor: colors.borderStrong,
    borderRadius: radii.full,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  reportModalCancelText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  reportModalSubmit: {
    alignItems: 'center',
    backgroundColor: colors.error,
    borderRadius: radii.full,
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  reportModalDone: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm + 2,
  },
  reportModalSubmitText: {
    color: colors.surface,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  reportModalDisabled: {
    opacity: 0.6,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  metaText: {
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  directionsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    gap: spacing.xs,
    ...shadows.sm,
  },
  directionsBtnText: {
    color: colors.surface,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  donationActions: {
    flexDirection: 'column',
    gap: spacing.sm,
    width: '100%',
  },
  donationDirectionsBtn: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    ...shadows.sm,
  },
  donationCompleteBtn: {
    borderRadius: radii.full,
    overflow: 'hidden',
    ...shadows.md,
  },
  donationCompleteGradient: {
    alignItems: 'center',
    borderRadius: radii.full,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  donationCompleteText: {
    color: colors.surface,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  photoActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
    width: '100%',
  },
  photoBtn: {
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
    borderRadius: radii.full,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  photoBtnText: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  sectionTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    color: colors.text,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  cacheNotice: {
    color: colors.warning,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  section: {
    backgroundColor: colors.surface,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  itemList: {
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  itemText: {
    flex: 1,
    fontSize: fontSize.md,
    color: colors.text,
    lineHeight: 22,
  },
  error: {
    fontSize: fontSize.md,
    color: colors.error,
    padding: spacing.md,
  },
  noStock: {
    fontSize: fontSize.md,
    color: colors.textMuted,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
});
