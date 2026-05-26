import { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { useAuthStore } from '../store/authStore';
import { useAuthRequiredModalStore } from '../store/authRequiredModalStore';
import { colors, fontSize, fontWeight, radii, shadows, spacing } from '../theme';

type Mode = 'signIn' | 'signUp';

WebBrowser.maybeCompleteAuthSession();

interface AuthRequiredModalProps {
  visible: boolean;
  title?: string;
  message?: string;
  onClose: () => void;
}

export default function AuthRequiredModal({
  visible,
  title = 'Sign in required',
  message = 'Create an account or sign in before uploading pantry scans.',
  onClose,
}: AuthRequiredModalProps) {
  const currentUser = useAuthStore((s) => s.currentUser);
  const error = useAuthStore((s) => s.error);
  const loading = useAuthStore((s) => s.loading);
  const signIn = useAuthStore((s) => s.signIn);
  const signUp = useAuthStore((s) => s.signUp);
  const signInWithGoogleToken = useAuthStore((s) => s.signInWithGoogleToken);
  const signInWithGooglePopup = useAuthStore((s) => s.signInWithGooglePopup);
  const clearError = useAuthStore((s) => s.clearError);
  const closeAuthRequiredModal = useAuthRequiredModalStore((s) => s.close);
  const [mode, setMode] = useState<Mode>('signIn');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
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
    if (visible) {
      setMode('signIn');
      clearError();
    }
  }, [clearError, visible]);

  useEffect(() => {
    if (visible && currentUser) onClose();
  }, [currentUser, onClose, visible]);

  useEffect(() => {
    if (googleResponse?.type !== 'success') return;
    const idToken = googleResponse.params.id_token;
    if (idToken) void signInWithGoogleToken(idToken);
  }, [googleResponse, signInWithGoogleToken]);

  function switchMode(nextMode: Mode) {
    setMode(nextMode);
    clearError();
  }

  function submitPassword() {
    if (mode === 'signUp') {
      if (!name.trim() || !email.trim() || !username.trim() || !password) {
        Alert.alert('Missing details', 'Enter your name, email, username, and password to create an account.');
        return;
      }
      void signUp(name, email, username, password);
      return;
    }
    if (!(username || email) || !password) {
      Alert.alert('Missing details', 'Enter your username or email and password.');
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

  function closeModal() {
    closeAuthRequiredModal();
    onClose();
  }
  const closeWebClickProps = Platform.OS === 'web'
    ? ({ onClick: closeModal } as unknown as Record<string, unknown>)
    : undefined;

  return (
    <Modal transparent animationType="fade" visible={visible && !currentUser} onRequestClose={closeModal}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <View style={styles.panel}>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Pressable
              {...closeWebClickProps}
              accessibilityLabel="Close sign-in prompt"
              accessibilityRole="button"
              hitSlop={10}
              onPress={closeModal}
              style={styles.inlineCloseBtn}
            >
              <Ionicons name="close" size={16} color={colors.textSecondary} />
              <Text style={styles.inlineCloseText}>Not now</Text>
            </Pressable>
            <View style={styles.iconWrap}>
              <Ionicons name="person-circle-outline" size={26} color={colors.primary} />
            </View>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.message}>{message}</Text>

            <View style={styles.modeSwitch}>
              <Pressable
                accessibilityRole="button"
                style={[styles.modeBtn, mode === 'signIn' && styles.modeBtnActive]}
                onPress={() => switchMode('signIn')}
              >
                <Text style={[styles.modeText, mode === 'signIn' && styles.modeTextActive]}>
                  Sign in
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                style={[styles.modeBtn, mode === 'signUp' && styles.modeBtnActive]}
                onPress={() => switchMode('signUp')}
              >
                <Text style={[styles.modeText, mode === 'signUp' && styles.modeTextActive]}>
                  Create
                </Text>
              </Pressable>
            </View>

            {mode === 'signUp' && (
              <>
                <Text style={styles.label}>Name</Text>
                <TextInput
                  autoCapitalize="words"
                  onChangeText={setName}
                  placeholder="Display name"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                  value={name}
                />
                <Text style={styles.label}>Email</Text>
                <TextInput
                  autoCapitalize="none"
                  keyboardType="email-address"
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                  value={email}
                />
              </>
            )}

            <Text style={styles.label}>{mode === 'signUp' ? 'Username' : 'Username or email'}</Text>
            <TextInput
              autoCapitalize="none"
              onChangeText={setUsername}
              placeholder={mode === 'signUp' ? 'choose_username' : 'username or email'}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              value={username}
            />
            <Text style={styles.label}>Password</Text>
            <TextInput
              onChangeText={setPassword}
              placeholder="At least 6 characters"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              style={styles.input}
              value={password}
            />

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <Pressable
              accessibilityRole="button"
              disabled={loading}
              onPress={submitPassword}
              style={[styles.primaryBtn, loading && styles.disabledBtn]}
            >
              <Ionicons
                name={mode === 'signUp' ? 'person-add-outline' : 'log-in-outline'}
                size={18}
                color={colors.surface}
              />
              <Text style={styles.primaryText}>
                {loading ? 'Working...' : mode === 'signUp' ? 'Create account' : 'Sign in'}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={googleDisabled}
              onPress={submitGoogle}
              style={[styles.googleBtn, googleDisabled && styles.disabledGoogleBtn]}
            >
              <Ionicons name="logo-google" size={18} color={colors.primary} />
              <Text style={styles.googleText}>
                {googleConfigured ? 'Continue with Google' : 'Google sign-in not configured'}
              </Text>
            </Pressable>

            <Pressable
              {...closeWebClickProps}
              accessibilityRole="button"
              hitSlop={10}
              style={styles.cancelBtn}
              onPress={closeModal}
            >
              <Text style={styles.cancelText}>Not now</Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    alignItems: 'center',
    backgroundColor: colors.overlay,
    flex: 1,
    justifyContent: 'center',
    padding: spacing.md,
    pointerEvents: 'auto',
  },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    maxHeight: '92%',
    maxWidth: 440,
    pointerEvents: 'auto',
    position: 'relative',
    width: '100%',
    ...shadows.lg,
  },
  inlineCloseBtn: {
    alignItems: 'center',
    alignSelf: 'flex-end',
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
  },
  inlineCloseText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  content: {
    alignItems: 'stretch',
    padding: spacing.lg,
    pointerEvents: 'auto',
  },
  iconWrap: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: radii.full,
    height: 52,
    justifyContent: 'center',
    marginBottom: spacing.sm,
    width: 52,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    marginBottom: spacing.xs,
    textAlign: 'center',
  },
  message: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
    lineHeight: 22,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  modeSwitch: {
    backgroundColor: colors.background,
    borderRadius: radii.md,
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.md,
    padding: spacing.xs,
  },
  modeBtn: {
    alignItems: 'center',
    borderRadius: radii.sm,
    flex: 1,
    minHeight: 40,
    justifyContent: 'center',
    pointerEvents: 'auto',
  },
  modeBtnActive: {
    backgroundColor: colors.surface,
    ...shadows.sm,
  },
  modeText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  modeTextActive: {
    color: colors.primary,
  },
  label: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    marginBottom: spacing.xs,
  },
  input: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    color: colors.text,
    fontSize: fontSize.md,
    marginBottom: spacing.sm,
    minHeight: 46,
    paddingHorizontal: spacing.md,
  },
  errorText: {
    color: colors.error,
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginBottom: spacing.sm,
  },
  primaryBtn: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'center',
    marginTop: spacing.xs,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    pointerEvents: 'auto',
  },
  disabledBtn: {
    opacity: 0.65,
  },
  primaryText: {
    color: colors.surface,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  googleBtn: {
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'center',
    marginTop: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    pointerEvents: 'auto',
  },
  disabledGoogleBtn: {
    opacity: 0.55,
  },
  googleText: {
    color: colors.primary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  cancelBtn: {
    alignSelf: 'center',
    marginTop: spacing.md,
    padding: spacing.sm,
    pointerEvents: 'auto',
  },
  cancelText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
});
