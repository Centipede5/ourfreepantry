import { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  Image,
  ScrollView,
  Platform,
  Alert,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import TermsGate from '../../../src/components/TermsGate';
import { insertPantry } from '../../../src/db/pantries';
import { savePantryPhoto } from '../../../src/db/photos';
import { colors, spacing, radii, fontSize, fontWeight, shadows } from '../../../src/theme';
import { useLocation } from '../../../src/hooks/useLocation';
import { useAuthStore } from '../../../src/store/authStore';
import { useAuthRequiredModalStore } from '../../../src/store/authRequiredModalStore';
import { useLegalConsentStore } from '../../../src/store/legalConsentStore';
import { usePantryStore } from '../../../src/store/pantryStore';
import type { PantryHoursType } from '../../../src/types/pantry';

export default function AddPantryScreen() {
  const router = useRouter();
  const { coords } = useLocation();

  const bumpPantries = usePantryStore((s) => s.bump);
  const currentUser = useAuthStore((s) => s.currentUser);
  const openAuthRequired = useAuthRequiredModalStore((s) => s.open);
  const hasAcceptedCurrentTerms = useLegalConsentStore((s) => s.hasAcceptedCurrentTerms);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [hoursType, setHoursType] = useState<PantryHoursType>('location_dependant_hours');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showTermsGate, setShowTermsGate] = useState(false);

  function requireSignedInForPantryWrite(): boolean {
    if (currentUser) return true;
    openAuthRequired({ message: 'Create an account or sign in before adding pantry updates.' });
    return false;
  }

  async function pickImage() {
    if (!requireSignedInForPantryWrite()) return;
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow photo access to add a pantry image.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!res.canceled && res.assets[0]) setImageUri(res.assets[0].uri);
  }

  async function takePhoto() {
    if (!requireSignedInForPantryWrite()) return;
    if (Platform.OS === 'web') {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (!res.canceled && res.assets[0]) setImageUri(res.assets[0].uri);
      return;
    }

    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow camera access to photograph the pantry.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.8 });
    if (!res.canceled && res.assets[0]) setImageUri(res.assets[0].uri);
  }

  async function geocodeAddress(addr: string): Promise<{ lat: number; lng: number }> {
    try {
      const results = await Location.geocodeAsync(addr);
      if (results.length > 0) {
        return { lat: results[0].latitude, lng: results[0].longitude };
      }
    } catch {
      // Geocoding is not supported on web; fall through to default.
    }
    return { lat: coords.lat, lng: coords.lng };
  }

  async function save() {
    if (!requireSignedInForPantryWrite()) return;
    if (!hasAcceptedCurrentTerms()) {
      setShowTermsGate(true);
      return;
    }
    if (!name.trim()) {
      Alert.alert('Name required', 'Please enter a name for the pantry.');
      return;
    }
    if (!address.trim()) {
      Alert.alert('Address required', 'Please enter an address so others can find it.');
      return;
    }

    setSaving(true);
    try {
      const { lat, lng } = await geocodeAddress(address.trim());
      const pantryId = await insertPantry(name.trim(), address.trim(), lat, lng, description.trim(), hoursType);
      if (imageUri) {
        await savePantryPhoto({ pantryId, imageUri, mode: 'pantry' });
      }
      bumpPantries();
      router.back();
    } catch (e) {
      Alert.alert('Error', 'Could not save the pantry. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <TermsGate
        visible={showTermsGate}
        onAccepted={() => {
          setShowTermsGate(false);
          void save();
        }}
        onCancel={() => setShowTermsGate(false)}
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {/* Header */}
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>Add Pantry</Text>
          <Pressable
            style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
            onPress={save}
            disabled={saving}
          >
            <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save'}</Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Image picker */}
          <Pressable style={styles.imagePicker} onPress={pickImage}>
            {imageUri ? (
              <Image source={{ uri: imageUri }} style={styles.imagePreview} resizeMode="cover" />
            ) : (
              <View style={styles.imagePlaceholder}>
                <Ionicons name="camera" size={36} color={colors.textMuted} />
                <Text style={styles.imagePlaceholderText}>Add Photo</Text>
              </View>
            )}
          </Pressable>

          <View style={styles.imageActions}>
            <Pressable style={styles.imageActionBtn} onPress={takePhoto}>
              <Ionicons name="camera-outline" size={16} color={colors.primary} />
              <Text style={styles.imageActionText}>Take Photo</Text>
            </Pressable>
            <Pressable style={styles.imageActionBtn} onPress={pickImage}>
              <Ionicons name="images-outline" size={16} color={colors.primary} />
              <Text style={styles.imageActionText}>Upload Photo</Text>
            </Pressable>
            {imageUri && (
              <Pressable style={styles.imageActionBtn} onPress={() => setImageUri(null)}>
                <Ionicons name="trash-outline" size={16} color={colors.error} />
                <Text style={[styles.imageActionText, { color: colors.error }]}>Remove</Text>
              </Pressable>
            )}
          </View>

          {/* Form fields */}
          <View style={styles.field}>
            <Text style={styles.label}>
              Name <Text style={styles.required}>*</Text>
            </Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="e.g. Cheltenham Community Pantry"
              placeholderTextColor={colors.textMuted}
              returnKeyType="next"
              autoCapitalize="words"
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>
              Address <Text style={styles.required}>*</Text>
            </Text>
            <TextInput
              style={styles.input}
              value={address}
              onChangeText={setAddress}
              placeholder="e.g. 123 Main St, Philadelphia, PA 19103"
              placeholderTextColor={colors.textMuted}
              returnKeyType="next"
              autoCapitalize="words"
              autoCorrect={false}
            />
            <Text style={styles.hint}>Used to show this pantry on the map.</Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Description</Text>
            <TextInput
              style={[styles.input, styles.multiline]}
              value={description}
              onChangeText={setDescription}
              placeholder="Hours, languages spoken, anything helpful..."
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={3}
              returnKeyType="done"
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Hours</Text>
            <View style={styles.segmented}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: hoursType === 'always_open' }}
                style={[styles.segment, hoursType === 'always_open' && styles.segmentActive]}
                onPress={() => setHoursType('always_open')}
              >
                <Ionicons
                  name="checkmark-circle-outline"
                  size={16}
                  color={hoursType === 'always_open' ? colors.surface : colors.primary}
                />
                <Text
                  style={[styles.segmentText, hoursType === 'always_open' && styles.segmentTextActive]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                >
                  Always open
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: hoursType === 'location_dependant_hours' }}
                style={[styles.segment, hoursType === 'location_dependant_hours' && styles.segmentActive]}
                onPress={() => setHoursType('location_dependant_hours')}
              >
                <Ionicons
                  name="time-outline"
                  size={16}
                  color={hoursType === 'location_dependant_hours' ? colors.surface : colors.primary}
                />
                <Text
                  style={[
                    styles.segmentText,
                    hoursType === 'location_dependant_hours' && styles.segmentTextActive,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  Location dependant
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.notice}>
            <Ionicons name="information-circle-outline" size={16} color={colors.textMuted} />
            <Text style={styles.noticeText}>
              After saving, go to the Upload tab to photograph and log this pantry's stock.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  backBtn: {
    width: 40, height: 40, borderRadius: radii.full,
    backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center',
    borderColor: colors.border, borderWidth: 1, ...shadows.sm,
  },
  title: { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.text },
  saveBtn: {
    backgroundColor: colors.primary, borderRadius: radii.full,
    paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2,
    ...shadows.sm,
  },
  saveBtnDisabled: { opacity: 0.5 },
  saveBtnText: { color: colors.surface, fontWeight: fontWeight.semibold, fontSize: fontSize.md },

  scroll: { flex: 1 },
  content: { padding: spacing.md, paddingBottom: 220 },

  imagePicker: {
    width: '100%', height: 210, borderRadius: radii.xl,
    overflow: 'hidden', marginBottom: spacing.sm,
    backgroundColor: colors.surfaceTint,
    borderWidth: 1, borderColor: colors.border,
    ...shadows.md,
  },
  imagePreview: { width: '100%', height: '100%' },
  imagePlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  imagePlaceholderText: { fontSize: fontSize.md, color: colors.textMuted },

  imageActions: {
    flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md,
  },
  imageActionBtn: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xs,
    backgroundColor: colors.surface, borderRadius: radii.lg,
    borderWidth: 1, borderColor: colors.border,
    ...shadows.sm,
  },
  imageActionText: { fontSize: fontSize.sm, color: colors.primary, fontWeight: fontWeight.medium },

  field: { marginBottom: spacing.md },
  label: { fontSize: fontSize.sm, fontWeight: fontWeight.semibold, color: colors.text, marginBottom: spacing.xs },
  required: { color: colors.error },
  input: {
    backgroundColor: colors.surface, borderRadius: radii.lg,
    borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2,
    fontSize: fontSize.md, color: colors.text,
  },
  multiline: { minHeight: 88, textAlignVertical: 'top', paddingTop: spacing.sm },
  hint: { fontSize: fontSize.xs, color: colors.textMuted, marginTop: spacing.xs },
  segmented: {
    backgroundColor: colors.surfaceTint,
    borderColor: colors.border,
    borderRadius: radii.lg,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    padding: spacing.xs,
  },
  segment: {
    alignItems: 'center',
    borderRadius: radii.md,
    flex: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    minHeight: 42,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  segmentActive: {
    backgroundColor: colors.primary,
  },
  segmentText: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  segmentTextActive: {
    color: colors.surface,
  },

  notice: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm,
    backgroundColor: colors.surfaceTint, borderRadius: radii.lg,
    padding: spacing.md, marginTop: spacing.sm,
    borderColor: colors.border, borderWidth: 1,
  },
  noticeText: { flex: 1, fontSize: fontSize.sm, color: colors.textMuted, lineHeight: 20 },
});
