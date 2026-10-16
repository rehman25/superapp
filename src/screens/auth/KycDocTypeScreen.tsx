// screens/auth/KycDocTypeScreen.tsx — Figma "20. Sign up – Scan": Choose an ID Document.

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Icon, { IconName } from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import SignupHeader from '../../components/SignupHeader';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { DocType, updateForm } from '../../store/signupSlice';
import type { AuthStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AuthStackParamList, 'KycDocType'>;

const OPTIONS: Array<{ value: DocType; icon: IconName }> = [
  { value: 'Passport', icon: 'passport' },
  { value: 'National Identity', icon: 'idCard' },
  { value: 'Driver License', icon: 'license' },
];

export default function KycDocTypeScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const saved = useAppSelector(s => s.signup.form.docType);
  const [doc, setDoc] = useState<DocType>(saved || 'Passport');

  function onContinue() {
    dispatch(updateForm({ docType: doc, identityType: doc }));
    navigation.navigate('KycReady', { step: 'id' });
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <SignupHeader
          onBack={() => navigation.goBack()}
          title="Choose an ID Document to Upload"
          subtitle="Make sure it's an original, unexpired document. Ensure the document is clear and all visible."
        />

        <Text style={styles.label}>Document Type</Text>
        {OPTIONS.map(o => {
          const sel = o.value === doc;
          return (
            <TouchableOpacity key={o.value} style={[styles.option, sel && styles.optionSel]} onPress={() => setDoc(o.value)} activeOpacity={0.8}>
              <View style={[styles.radio, sel && styles.radioSel]}>{sel ? <View style={styles.radioDot} /> : null}</View>
              <View style={styles.iconWrap}>
                <Icon name={o.icon} size={18} color={sel ? colors.primaryStrong : colors.textIconGrey} />
              </View>
              <Text style={[styles.optionText, sel && { color: colors.textPrimary }]}>{o.value}</Text>
            </TouchableOpacity>
          );
        })}

        <View style={{ flex: 1 }} />
        <PrimaryButton title="Continue" variant="signup" onPress={onContinue} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, paddingHorizontal: spacing.xl, paddingBottom: spacing.base },
  label: { fontSize: 12, fontWeight: '600', color: colors.textSecondaryOtp, marginTop: spacing.xxl, marginBottom: spacing.s },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, height: 54, borderWidth: 1, borderColor: colors.borderCard, borderRadius: radii.md, paddingHorizontal: spacing.m, marginBottom: spacing.s, backgroundColor: colors.surface },
  optionSel: { borderColor: colors.primaryStrong, backgroundColor: colors.surfaceSelected },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: colors.disabledBorder, alignItems: 'center', justifyContent: 'center' },
  radioSel: { borderColor: colors.primaryStrong },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primaryStrong },
  iconWrap: { width: 30, height: 30, borderRadius: 6, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  optionText: { fontSize: 14, color: colors.textInput, fontWeight: '500' },
});
