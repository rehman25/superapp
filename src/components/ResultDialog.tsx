// components/ResultDialog.tsx — Figma signup dialogs:
//   • processing (centered card + spinner)           — frame 14
//   • result sheet (bottom card, ✓ / ✗ icon, CTA)    — frames 15/16, 26/27, 33/34
//   • confirm (centered card, image, two actions)    — frames 12, 24, 31

import React from 'react';
import { ActivityIndicator, Image, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import PrimaryButton from './PrimaryButton';
import { images } from '../assets';
import { colors, radii, spacing } from '../theme';

interface BaseProps {
  visible: boolean;
  title?: string;
  message: string;
}

export function ProcessingDialog({ visible, message }: BaseProps) {
  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.scrim}>
        <View style={styles.centerCard}>
          <ActivityIndicator size="large" color={colors.primaryStrong} />
          <Text style={styles.centerMsg}>{message}</Text>
        </View>
      </View>
    </Modal>
  );
}

interface ResultProps extends BaseProps {
  kind: 'success' | 'failed';
  primaryLabel: string;
  onPrimary: () => void;
  onRequestClose?: () => void;
}

export function ResultSheet({ visible, kind, title, message, primaryLabel, onPrimary, onRequestClose }: ResultProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onRequestClose}>
      <View style={styles.scrimBottom}>
        <View style={styles.sheet}>
          <Image
            source={kind === 'success' ? images.success : images.failed}
            style={styles.resultIcon}
            resizeMode="contain"
          />
          <Text style={styles.sheetTitle}>{title}</Text>
          <Text style={styles.sheetMsg}>{message}</Text>
          <PrimaryButton title={primaryLabel} variant="signup" onPress={onPrimary} style={{ alignSelf: 'stretch', marginTop: spacing.xl }} />
        </View>
      </View>
    </Modal>
  );
}

interface ConfirmProps extends BaseProps {
  image?: any;
  cancelLabel?: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({
  visible, title, message, image, cancelLabel = 'No, Cancel', confirmLabel = 'Yes, I Agree', onCancel, onConfirm,
}: ConfirmProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.scrim}>
        <View style={styles.confirmCard}>
          {image ? <Image source={image} style={styles.confirmImg} resizeMode="contain" /> : null}
          <Text style={styles.confirmTitle}>{title}</Text>
          <Text style={styles.confirmMsg}>{message}</Text>
          <View style={styles.confirmRow}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onCancel}>
              <Text style={styles.cancelText}>{cancelLabel}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.agreeBtn} onPress={onConfirm}>
              <Text style={styles.agreeText}>{confirmLabel}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrimStrong, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl },
  scrimBottom: { flex: 1, backgroundColor: colors.scrimStrong, justifyContent: 'flex-end' },
  centerCard: { width: '100%', maxWidth: 320, backgroundColor: colors.surface, borderRadius: radii.xl, paddingVertical: spacing.huge, paddingHorizontal: spacing.xxl, alignItems: 'center', gap: spacing.base },
  centerMsg: { fontSize: 14, color: colors.textInput, textAlign: 'center', lineHeight: 20, fontWeight: '500' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, paddingHorizontal: spacing.xxl, paddingTop: spacing.huge, paddingBottom: spacing.huge, alignItems: 'center' },
  resultIcon: { width: 64, height: 64 },
  sheetTitle: { fontSize: 18, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.base, textAlign: 'center' },
  sheetMsg: { fontSize: 13, color: colors.textSecondaryOtp, textAlign: 'center', lineHeight: 19, marginTop: spacing.s, paddingHorizontal: spacing.s },
  confirmCard: { width: '100%', maxWidth: 330, backgroundColor: colors.surface, borderRadius: radii.xl, paddingHorizontal: spacing.xl, paddingTop: spacing.xxl, paddingBottom: spacing.xl, alignItems: 'center' },
  confirmImg: { width: 110, height: 110 },
  confirmTitle: { fontSize: 18, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.m, textAlign: 'center' },
  confirmMsg: { fontSize: 13, color: colors.textSecondaryAlt, textAlign: 'center', lineHeight: 19, marginTop: spacing.s },
  confirmRow: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.xl, alignSelf: 'stretch' },
  cancelBtn: { flex: 1, height: 42, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontSize: 15, color: colors.primaryStrong, fontWeight: '600' },
  agreeBtn: { flex: 1, height: 42, borderRadius: radii.md, backgroundColor: colors.primaryStrong, alignItems: 'center', justifyContent: 'center' },
  agreeText: { fontSize: 15, color: colors.onPrimary, fontWeight: '600' },
});
