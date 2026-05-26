import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { useAuthStore } from '../../../src/store/authStore';
import { LEGAL_LINKS } from '../../../src/legal/policies';
import { colors, fontSize, fontWeight, radii, shadows, spacing } from '../../../src/theme';
import {
  DEFAULT_DONATION_TRAVEL_DISTANCE_MI,
  MAX_DONATION_TRAVEL_DISTANCE_MI,
  MIN_DONATION_TRAVEL_DISTANCE_MI,
  formatDonationTravelDistanceMiles,
} from '../../../src/utils/donationPreferences';

type Mode = 'signIn' | 'signUp';

WebBrowser.maybeCompleteAuthSession();

export default function AccountScreen() {
  const { mode: requestedMode } = useLocalSearchParams<{ mode?: string }>();
  const user = useAuthStore((s) => s.currentUser);
  const error = useAuthStore((s) => s.error);
  const loading = useAuthStore((s) => s.loading);
  const signIn = useAuthStore((s) => s.signIn);
  const signUp = useAuthStore((s) => s.signUp);
  const signInWithGoogleToken = useAuthStore((s) => s.signInWithGoogleToken);
  const signInWithGooglePopup = useAuthStore((s) => s.signInWithGooglePopup);
  const signOut = useAuthStore((s) => s.signOut);
  const updateDonationTravelDistance = useAuthStore((s) => s.updateDonationTravelDistance);
  const requestAccountDeletion = useAuthStore((s) => s.requestAccountDeletion);
  const clearError = useAuthStore((s) => s.clearError);
  const [mode, setMode] = useState<Mode>('signIn');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [donationTravelInput, setDonationTravelInput] = useState(
    formatDonationTravelDistanceMiles(DEFAULT_DONATION_TRAVEL_DISTANCE_MI)
  );
  const [preferenceSaving, setPreferenceSaving] = useState(false);
  const scoreScale = useRef(new Animated.Value(1)).current;
  const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const googleAndroidClientId = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID?.trim();
  const googleConfigured = Platform.OS === 'web'
    ? Boolean(googleWebClientId)
    : Boolean(Platform.OS === 'ios' ? googleIosClientId : googleAndroidClientId);
  const [googleRequest, googleResponse, promptGoogle] = Google.useIdTokenAuthRequest({
    webClientId: googleWebClientId || 'disabled-web-client-id.apps.googleusercontent.com',
    iosClientId: googleIosClientId || 'disabled-ios-client-id.apps.googleusercontent.com',
    androidClientId: googleAndroidClientId || 'disabled-android-client-id.apps.googleusercontent.com',
    selectAccount: true,
  });
  const googleDisabled = !googleConfigured || loading || (Platform.OS !== 'web' && !googleRequest);

  useEffect(() => {
    if (requestedMode === 'signUp' || requestedMode === 'signIn') {
      setMode(requestedMode);
    }
  }, [requestedMode]);

  useEffect(() => {
    clearError();
  }, [mode, clearError]);

  useEffect(() => {
    Animated.sequence([
      Animated.spring(scoreScale, { toValue: 1.08, useNativeDriver: Platform.OS !== 'web' }),
      Animated.spring(scoreScale, { toValue: 1, useNativeDriver: Platform.OS !== 'web' }),
    ]).start();
  }, [scoreScale, user?.score]);

  useEffect(() => {
    if (!user) return;
    setDonationTravelInput(formatDonationTravelDistanceMiles(user.donationTravelDistanceMiles));
  }, [user?.donationTravelDistanceMiles, user?.uid]);

  useEffect(() => {
    if (googleResponse?.type !== 'success') return;
    const idToken = googleResponse.params.id_token;
    if (idToken) {
      void signInWithGoogleToken(idToken);
    }
  }, [googleResponse, signInWithGoogleToken]);

  function submitPassword() {
    if (mode === 'signUp') {
      void signUp(name, email, username, password);
      return;
    }
    void signIn(username || email, password);
  }

  function submitGoogle() {
    if (!googleConfigured) {
      Alert.alert('Google sign-in unavailable', 'Add the Google OAuth client ID for this platform before using Google sign-in.');
      return;
    }
    if (Platform.OS === 'web') {
      void signInWithGooglePopup();
      return;
    }
    void promptGoogle();
  }

  function openLink(url: string) {
    void Linking.openURL(url);
  }

  async function saveDonationPreference() {
    const parsedMiles = Number(donationTravelInput.trim().replace(',', '.'));
    if (
      !Number.isFinite(parsedMiles)
      || parsedMiles < MIN_DONATION_TRAVEL_DISTANCE_MI
      || parsedMiles > MAX_DONATION_TRAVEL_DISTANCE_MI
    ) {
      Alert.alert(
        'Enter miles',
        `Use a number from ${MIN_DONATION_TRAVEL_DISTANCE_MI} to ${MAX_DONATION_TRAVEL_DISTANCE_MI}.`
      );
      return;
    }

    setPreferenceSaving(true);
    const saved = await updateDonationTravelDistance(parsedMiles);
    setPreferenceSaving(false);
    if (saved) {
      Alert.alert('Preference saved', 'Donation recommendations will use your updated distance.');
    }
  }

  function confirmDeletionRequest() {
    Alert.alert(
      'Request account deletion?',
      'We will record your request and delete the account data covered by the privacy policy.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Request',
          style: 'destructive',
          onPress: () => {
            void requestAccountDeletion().then((submitted) => {
              if (submitted) {
                Alert.alert('Request submitted', 'We saved your account deletion request.');
              }
            });
          },
        },
      ]
    );
  }

  if (user) {
    return (
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={styles.eyebrow}>Your contribution profile</Text>
          <Text style={styles.title}>Account</Text>
          <View style={styles.profileCard}>
            <View style={styles.avatar}>
              <Ionicons
                name={user.provider === 'google' ? 'logo-google' : 'person'}
                size={34}
                color={colors.primary}
              />
            </View>
            <Text style={styles.profileName}>{user.name}</Text>
            <Text style={styles.profileMeta}>@{user.username}</Text>
            <Text style={styles.profileMeta}>{user.email}</Text>
            <View style={styles.providerPill}>
              <Text style={styles.providerText}>
                {user.provider === 'google' ? 'Google account' : 'Username/password'}
              </Text>
            </View>

            <Animated.View style={[styles.scoreCard, { transform: [{ scale: scoreScale }] }]}>
              <Text style={styles.scoreLabel}>Community score</Text>
              <Text style={styles.scoreValue}>{user.score}</Text>
              <Text style={styles.scoreHint}>Earn 10 points for every pantry stock photo you save.</Text>
            </Animated.View>

            <Pressable style={styles.signOutBtn} onPress={() => void signOut()}>
              <Ionicons name="log-out-outline" size={18} color={colors.primary} />
              <Text style={styles.signOutText}>Sign out</Text>
            </Pressable>
          </View>
          <View style={styles.preferenceCard}>
            <Text style={styles.preferenceTitle}>Donation routing</Text>
            <Text style={styles.preferenceLabel}>Extra miles for an empty pantry</Text>
            <View style={styles.preferenceInputRow}>
              <TextInput
                accessibilityLabel="Extra donation travel miles"
                value={donationTravelInput}
                onChangeText={setDonationTravelInput}
                placeholder="1"
                placeholderTextColor={colors.textMuted}
                keyboardType="decimal-pad"
                style={styles.preferenceInput}
              />
              <Text style={styles.preferenceUnit}>mi</Text>
            </View>
            {error && <Text style={styles.error}>{error}</Text>}
            <Pressable
              style={[styles.preferenceButton, (loading || preferenceSaving) && styles.disabledBtn]}
              onPress={() => void saveDonationPreference()}
              disabled={loading || preferenceSaving}
            >
              <Ionicons name="save-outline" size={18} color={colors.surface} />
              <Text style={styles.preferenceButtonText}>
                {preferenceSaving ? 'Saving...' : 'Save preference'}
              </Text>
            </Pressable>
          </View>
          <View style={styles.legalCard}>
            <Text style={styles.legalTitle}>Legal</Text>
            <Pressable style={styles.legalRow} onPress={() => openLink(LEGAL_LINKS.privacyUrl)}>
              <Ionicons name="document-text-outline" size={18} color={colors.primary} />
              <Text style={styles.legalText}>Privacy Policy</Text>
            </Pressable>
            <Pressable style={styles.legalRow} onPress={() => openLink(LEGAL_LINKS.termsUrl)}>
              <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
              <Text style={styles.legalText}>Terms of Use</Text>
            </Pressable>
            <Pressable style={styles.legalRow} onPress={() => openLink(LEGAL_LINKS.supportUrl)}>
              <Ionicons name="help-circle-outline" size={18} color={colors.primary} />
              <Text style={styles.legalText}>Support</Text>
            </Pressable>
            <Pressable style={styles.deleteRow} onPress={confirmDeletionRequest} disabled={loading}>
              <Ionicons name="trash-outline" size={18} color={colors.error} />
              <Text style={styles.deleteText}>Request account deletion</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboard}
      >
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={styles.eyebrow}>Your contribution profile</Text>
          <Text style={styles.title}>Account</Text>
          <Text style={styles.subtitle}>Sign in to track your upload score. You can keep using the app as a guest.</Text>

          <View style={styles.card}>
            <View style={styles.modeRow}>
              <Pressable
                style={[styles.modeButton, mode === 'signIn' && styles.modeButtonActive]}
                onPress={() => setMode('signIn')}
              >
                <Text style={[styles.modeText, mode === 'signIn' && styles.modeTextActive]}>Sign in</Text>
              </Pressable>
              <Pressable
                style={[styles.modeButton, mode === 'signUp' && styles.modeButtonActive]}
                onPress={() => setMode('signUp')}
              >
                <Text style={[styles.modeText, mode === 'signUp' && styles.modeTextActive]}>Create</Text>
              </Pressable>
            </View>

            {mode === 'signUp' && (
              <>
                <Text style={styles.label}>Name</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="Your name"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
                <Text style={styles.label}>Email</Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  style={styles.input}
                />
              </>
            )}

            <Text style={styles.label}>{mode === 'signIn' ? 'Username or email' : 'Username'}</Text>
            <TextInput
              value={username}
              onChangeText={setUsername}
              placeholder={mode === 'signIn' ? 'username or email' : 'username'}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={styles.input}
            />
            <Text style={styles.label}>Password</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="At least 6 characters"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              style={styles.input}
            />

            {error && <Text style={styles.error}>{error}</Text>}

            <Pressable
              style={[styles.primaryBtn, loading && styles.disabledBtn]}
              onPress={submitPassword}
              disabled={loading}
            >
              <Ionicons name={mode === 'signIn' ? 'log-in-outline' : 'person-add-outline'} size={18} color={colors.surface} />
              <Text style={styles.primaryText}>
                {loading ? 'Working...' : mode === 'signIn' ? 'Sign in' : 'Create account'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.card}>
            <View style={styles.googleHeader}>
              <Ionicons name="logo-google" size={22} color={colors.primary} />
              <Text style={styles.googleTitle}>Continue with Google</Text>
            </View>
            <Text style={styles.googleCopy}>
              Uses Firebase Authentication with your configured Google OAuth client IDs.
            </Text>
            <Pressable
              style={[styles.googleBtn, googleDisabled && styles.disabledBtn]}
              onPress={submitGoogle}
              disabled={googleDisabled}
            >
              <Ionicons name="logo-google" size={18} color={colors.primary} />
              <Text style={styles.googleBtnText}>
                {loading ? 'Working...' : googleConfigured ? 'Continue with Google' : 'Google sign-in not configured'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.guestNote}>
            <Ionicons name="checkmark-circle-outline" size={18} color={colors.textMuted} />
            <Text style={styles.guestText}>Guests can browse pantry information. Sign in before adding shared photos or pantry updates.</Text>
          </View>
          <View style={styles.legalCard}>
            <Text style={styles.legalTitle}>Legal</Text>
            <Pressable style={styles.legalRow} onPress={() => openLink(LEGAL_LINKS.privacyUrl)}>
              <Ionicons name="document-text-outline" size={18} color={colors.primary} />
              <Text style={styles.legalText}>Privacy Policy</Text>
            </Pressable>
            <Pressable style={styles.legalRow} onPress={() => openLink(LEGAL_LINKS.termsUrl)}>
              <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
              <Text style={styles.legalText}>Terms of Use</Text>
            </Pressable>
            <Pressable style={styles.legalRow} onPress={() => openLink(LEGAL_LINKS.supportUrl)}>
              <Ionicons name="help-circle-outline" size={18} color={colors.primary} />
              <Text style={styles.legalText}>Support</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  keyboard: { flex: 1 },
  content: { padding: spacing.md, paddingBottom: 220 },
  eyebrow: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    marginTop: spacing.sm,
    textTransform: 'uppercase',
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xxxl,
    fontWeight: fontWeight.bold,
    marginBottom: spacing.xs,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
    lineHeight: 22,
    marginBottom: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    marginBottom: spacing.md,
    padding: spacing.md,
    ...shadows.md,
  },
  modeRow: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.full,
    flexDirection: 'row',
    marginBottom: spacing.md,
    padding: 3,
  },
  modeButton: {
    alignItems: 'center',
    borderRadius: radii.full,
    flex: 1,
    paddingVertical: spacing.sm,
  },
  modeButtonActive: { backgroundColor: colors.primary },
  modeText: { color: colors.textSecondary, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  modeTextActive: { color: colors.surface },
  label: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    marginBottom: spacing.xs,
  },
  input: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    color: colors.text,
    fontSize: fontSize.md,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  error: {
    color: colors.error,
    fontSize: fontSize.sm,
    marginBottom: spacing.sm,
  },
  primaryBtn: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'center',
    marginTop: spacing.xs,
    paddingVertical: spacing.md,
    ...shadows.sm,
  },
  primaryText: { color: colors.surface, fontSize: fontSize.md, fontWeight: fontWeight.semibold },
  disabledBtn: { opacity: 0.58 },
  googleHeader: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xs },
  googleTitle: { color: colors.text, fontSize: fontSize.lg, fontWeight: fontWeight.bold },
  googleCopy: { color: colors.textSecondary, fontSize: fontSize.sm, lineHeight: 20, marginBottom: spacing.md },
  googleBtn: {
    alignItems: 'center',
    backgroundColor: colors.surfaceTint,
    borderColor: colors.primary,
    borderRadius: radii.full,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'center',
    marginTop: spacing.xs,
    paddingVertical: spacing.md,
  },
  googleBtnText: { color: colors.primary, fontSize: fontSize.md, fontWeight: fontWeight.semibold },
  guestNote: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  guestText: { color: colors.textMuted, flex: 1, fontSize: fontSize.sm, lineHeight: 19 },
  legalCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    marginTop: spacing.md,
    padding: spacing.md,
    ...shadows.sm,
  },
  legalTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    marginBottom: spacing.sm,
  },
  legalRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  legalText: {
    color: colors.primary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  deleteRow: {
    alignItems: 'center',
    borderTopColor: colors.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingTop: spacing.md,
  },
  deleteText: {
    color: colors.error,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  profileCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    ...shadows.md,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: radii.xl,
    height: 86,
    justifyContent: 'center',
    marginBottom: spacing.md,
    width: 86,
  },
  profileName: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    marginBottom: spacing.xs,
    textAlign: 'center',
  },
  profileMeta: { color: colors.textSecondary, fontSize: fontSize.md, marginBottom: 2, textAlign: 'center' },
  providerPill: {
    backgroundColor: colors.accentLight,
    borderRadius: radii.full,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  providerText: { color: colors.warning, fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  scoreCard: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: colors.primary,
    borderRadius: radii.lg,
    marginTop: spacing.lg,
    padding: spacing.lg,
    ...shadows.md,
  },
  scoreLabel: { color: 'rgba(255,255,255,0.78)', fontSize: fontSize.sm, fontWeight: fontWeight.semibold },
  scoreValue: { color: colors.surface, fontSize: 48, fontWeight: fontWeight.bold, marginVertical: spacing.xs },
  scoreHint: { color: 'rgba(255,255,255,0.82)', fontSize: fontSize.sm, lineHeight: 20, textAlign: 'center' },
  signOutBtn: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  signOutText: { color: colors.primary, fontSize: fontSize.md, fontWeight: fontWeight.semibold },
  preferenceCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    marginTop: spacing.md,
    padding: spacing.md,
    ...shadows.sm,
  },
  preferenceTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    marginBottom: spacing.sm,
  },
  preferenceLabel: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    marginBottom: spacing.xs,
  },
  preferenceInputRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  preferenceInput: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    color: colors.text,
    flex: 1,
    fontSize: fontSize.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  preferenceUnit: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    minWidth: 24,
  },
  preferenceButton: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'center',
    paddingVertical: spacing.md,
    ...shadows.sm,
  },
  preferenceButtonText: {
    color: colors.surface,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
});
