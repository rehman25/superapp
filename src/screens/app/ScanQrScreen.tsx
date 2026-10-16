// screens/app/ScanQrScreen.tsx — Figma "66. Scan QR".
// Dark camera with the scan window and the three-way bottom bar (Enter NFC · Scan QR ·
// Open Gallery). Scanning uses VisionCamera's built-in code scanner
// (VisionCamera_enableCodeScanner=true); the payload is checked with `analyze_qrc_data`
// (reference ScanFragment) and the merchant strings are read from the EMV payload.
// A Samilgo (Mobile PIN) session takes the old PurchaseActivity path instead: `analyze_qrc_data` on the
// gateway sorts the code (UPI EMV / NONUPI URL / UPI URL / AppO static) → MerchantPay or MerchantPayWeb.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useCodeScanner,
} from 'react-native-vision-camera';
import { launchImageLibrary } from 'react-native-image-picker';
import BarcodeScanning from '@react-native-ml-kit/barcode-scanning';
import Icon, { IconName } from '../../components/Icon';
import { colors, radii, spacing } from '../../theme';
import { qrParse } from '../../services/portalApi';
import { merchantFromResponse, parseEmvQr } from '../../utils/emvQr';
import type { AppStackParamList } from '../../navigation/types';
import { showAlert } from '../../components/AppModal';
import { useAppSelector } from '../../store';
import { analyzeMerchantQr } from '../../services/merchantPay';
import BackButton from '../../components/BackButton';

type Props = NativeStackScreenProps<AppStackParamList, 'ScanQr'>;

const W = Dimensions.get('window').width;
const BOX = Math.min(W - spacing.giant2 * 2, 260);

const TABS: { key: string; label: string; icon: IconName }[] = [
  { key: 'nfc', label: 'Enter NFC', icon: 'device' },
  { key: 'scan', label: 'Scan QR', icon: 'scan' },
  { key: 'gallery', label: 'Open Gallery', icon: 'grid' },
];

export default function ScanQrScreen({ navigation }: Props) {
  const device = useCameraDevice('back');
  const { hasPermission, requestPermission } = useCameraPermission();
  const handled = useRef(false);
  const [busy, setBusy] = useState(false);
  const semOnly = useAppSelector(s => s.auth.semOnly);
  const profile = useAppSelector(s => s.auth.profile);

  useEffect(() => {
    if (!hasPermission) requestPermission();
  }, [hasPermission, requestPermission]);

  const onPayload = useCallback(
    async (payload: string) => {
      if (handled.current) return;
      handled.current = true;
      setBusy(true);

      // old ScanQrFragment.checkType → PurchaseActivity.onQRScanSuccess / onNonUpiStandard
      if (semOnly && profile) {
        try {
          const qr = await analyzeMerchantQr(profile, payload);
          setBusy(false);
          if (qr.kind === 'upiUrl') navigation.replace('MerchantPayWeb', { url: payload });
          else navigation.replace('MerchantPay', { scanText: payload, qr });
        } catch (e: any) {
          setBusy(false);
          showAlert('Scan QR', e?.message || 'This QR code could not be read.', [{ text: 'OK', onPress: () => (handled.current = false) }]);
        }
        return;
      }

      const local = parseEmvQr(payload);
      let merchant = {
        merchantName: local.merchantName,
        city: local.city,
        mid: local.mid,
        tid: local.tid,
        amount: local.amount,
      };

      try {
        const resp = await qrParse(payload);
        const fromApi = merchantFromResponse(resp);
        merchant = {
          merchantName: fromApi.merchantName || merchant.merchantName,
          city: fromApi.city || merchant.city,
          mid: fromApi.mid || merchant.mid,
          tid: fromApi.tid || merchant.tid,
          amount: fromApi.amount || merchant.amount,
        };
      } catch (e: any) {
        if (!local.isEmv) {
          setBusy(false);
          handled.current = false;
          showAlert('Scan QR', e?.message || 'This QR code could not be read.');
          return;
        }
      }

      setBusy(false);
      navigation.replace('PayMerchant', {
        payload,
        merchantName: merchant.merchantName || 'Merchant',
        city: merchant.city,
        mid: merchant.mid,
        tid: merchant.tid,
        presetAmount: merchant.amount,
      });
    },
    [navigation, semOnly, profile],
  );

  /** Figma 66 "Open Gallery": read a QR out of a saved picture (ML Kit, on device). */
  const pickFromGallery = useCallback(async () => {
    try {
      const res = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1 });
      const uri = res.assets?.[0]?.uri;
      if (!uri) return;
      setBusy(true);
      const codes = await BarcodeScanning.scan(uri);
      const value = codes?.find(c => !!c.value)?.value;
      setBusy(false);
      if (!value) {
        showAlert('Open Gallery', 'No QR or barcode was found in that picture.');
        return;
      }
      onPayload(value);
    } catch (e: any) {
      setBusy(false);
      showAlert('Open Gallery', e?.message || 'That picture could not be read.');
    }
  }, [onPayload]);

  const codeScanner = useCodeScanner({
    codeTypes: ['qr', 'ean-13', 'code-128', 'code-39', 'pdf-417'],
    onCodeScanned: codes => {
      const value = codes.find(c => !!c.value)?.value;
      if (value) onPayload(value);
    },
  });

  return (
    <View style={styles.root}>
      {hasPermission && device ? (
        <Camera style={StyleSheet.absoluteFill} device={device} isActive={!busy} codeScanner={codeScanner} />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.noCam]}>
          <Text style={styles.noCamText}>
            {device ? 'Camera permission is required to scan a QR code.' : 'No camera available.'}
          </Text>
        </View>
      )}

      <SafeAreaView style={styles.ui} edges={['top', 'bottom']}>
        <View style={styles.top}>
          <BackButton dark />
          <Text style={styles.title}>Scan QR</Text>
          <View style={{ width: 40 }} />
        </View>

        <View style={styles.middle}>
          <View style={styles.box}>
            <View style={[styles.corner, styles.tl]} />
            <View style={[styles.corner, styles.tr]} />
            <View style={[styles.corner, styles.bl]} />
            <View style={[styles.corner, styles.br]} />
            <View style={styles.line} />
          </View>
          <Text style={styles.hint}>
            {busy ? 'Reading the code…' : 'Make sure the code is clear and fully visible'}
          </Text>
        </View>

        <View style={styles.tabs}>
          {TABS.map(t => {
            const on = t.key === 'scan';
            return (
              <TouchableOpacity
                key={t.key}
                style={styles.tab}
                onPress={() => {
                  if (t.key === 'nfc') navigation.replace('PayCode', { tab: 'nfc' });
                  if (t.key === 'gallery') pickFromGallery();
                }}>
                <Icon name={t.icon} size={20} color={on ? colors.primary : colors.textIconGrey} />
                <Text style={[styles.tabText, on && { color: colors.primary, fontWeight: '700' }]}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  noCam: { alignItems: 'center', justifyContent: 'center', padding: spacing.xxl },
  noCamText: { color: colors.onPrimary, textAlign: 'center', fontSize: 14 },

  ui: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 56,
    paddingHorizontal: spacing.base,
  },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },

  middle: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  box: { width: BOX, height: BOX, justifyContent: 'center' },
  corner: { position: 'absolute', width: 36, height: 36, borderColor: colors.onPrimary },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: radii.xl },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: radii.xl },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: radii.xl },
  br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: radii.xl },
  line: { height: 2, backgroundColor: '#2ED47A', marginHorizontal: spacing.xl },
  hint: { color: 'rgba(255,255,255,0.75)', fontSize: 12, marginTop: spacing.xl, textAlign: 'center', paddingHorizontal: spacing.xxl },

  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    paddingVertical: spacing.base,
  },
  tab: { flex: 1, alignItems: 'center', gap: 6 },
  tabText: { fontSize: 12, color: colors.textIconGrey },
});
