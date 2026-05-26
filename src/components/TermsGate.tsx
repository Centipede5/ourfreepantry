import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LEGAL_LINKS, UGC_TERMS_SUMMARY } from '../legal/policies';
import { useLegalConsentStore } from '../store/legalConsentStore';
import { colors, fontSize, fontWeight, radii, shadows, spacing } from '../theme';

interface TermsGateProps {
  visible: boolean;
  onAccepted: () => void;
  onCancel: () => void;
}

export default function TermsGate({ visible, onAccepted, onCancel }: TermsGateProps) {
  const acceptTerms = useLegalConsentStore((state) => state.acceptTerms);

  async function accept() {
    await acceptTerms();
    onAccepted();
  }

  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={onCancel}>
      <View style={styles.overlay}>
        <View style={styles.panel}>
          <View style={styles.iconWrap}>
            <Ionicons name="shield-checkmark-outline" size={26} color={colors.primary} />
          </View>
          <Text style={styles.title}>Community Content Terms</Text>
          <Text style={styles.body}>
            Before adding pantry information or photos, accept the current OurFreePantry terms.
          </Text>
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {UGC_TERMS_SUMMARY.map((item) => (
              <View key={item} style={styles.termRow}>
                <Ionicons name="checkmark-circle-outline" size={16} color={colors.primary} />
                <Text style={styles.termText}>{item}</Text>
              </View>
            ))}
          </ScrollView>
          <Text style={styles.linkCopy}>
            Full terms: {LEGAL_LINKS.termsUrl}
          </Text>
          <View style={styles.actions}>
            <Pressable style={styles.cancelBtn} onPress={onCancel}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable style={styles.acceptBtn} onPress={() => void accept()}>
              <Text style={styles.acceptText}>Accept</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: spacing.md,
  },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    maxWidth: 440,
    padding: spacing.lg,
    width: '100%',
    ...shadows.lg,
  },
  iconWrap: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: radii.full,
    height: 52,
    justifyContent: 'center',
    marginBottom: spacing.md,
    width: 52,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  body: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  list: { maxHeight: 190 },
  listContent: { gap: spacing.sm },
  termRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  termText: {
    color: colors.text,
    flex: 1,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  linkCopy: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    lineHeight: 17,
    marginTop: spacing.md,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  cancelBtn: {
    alignItems: 'center',
    borderColor: colors.borderStrong,
    borderRadius: radii.full,
    borderWidth: 1,
    flex: 1,
    paddingVertical: spacing.md,
  },
  cancelText: {
    color: colors.primary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  acceptBtn: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    flex: 1,
    paddingVertical: spacing.md,
  },
  acceptText: {
    color: colors.surface,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
});

