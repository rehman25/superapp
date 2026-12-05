// components/PaymentReceipt.tsx — the one receipt every Samilgo money movement ends on (Send Money / card to card,
// Scan merchant QR & pay). Layout per the client's screenshot (2026-10-06, user: "after transaction reciept design
// should be like this"): a soft grey panel with the counter-party's name in blue on top, then label · value rows
// (Transaction No, Transaction Time, Transaction Date "05-Oct-2026", Currency, Sender Name, Transaction Type,
// Card No with the UnionPay mark, Voucher No, Trade Reference No, Tracing No, Amount), and the masked card as a
// CODE-128 barcode with the number under it. A status line sits above it ("Payment Successful" only when the caller
// says `ok`; "Failed" + the switch's own words otherwise), and Share / Back to Home below.
// Share sends the receipt as a PICTURE of the block above the buttons (utils/shareReceipt.ts), with `shareText` as the
// caption — Moe 2026-10-30 wanted the shared receipt to look like this one, not a line of text.

import React, { useRef } from 'react';
import { Image, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Barcode from 'react-native-barcode-svg';
import Icon from './Icon';
import { colors, radii, spacing } from '../theme';
import { brandLogos } from '../assets/home';
import { shareReceiptImage } from '../utils/shareReceipt';
import { showToast } from './AppModal';

const NAVY = '#0A1E5A';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "05-Oct-2026" from ddMMyyyy (txn_info.local_date) or yyyyMMdd… (UMPS msgInfo.timeStamp). */
export function receiptDate(raw?: string, order: 'dmy' | 'ymd' = 'dmy'): string {
  const x = String(raw || '').replace(/\D/g, '');
  if (x.length < 8) return 'NA';
  const [d, m, y] = order === 'dmy' ? [x.slice(0, 2), x.slice(2, 4), x.slice(4, 8)] : [x.slice(6, 8), x.slice(4, 6), x.slice(0, 4)];
  const mon = MONTHS[Number(m) - 1];
  return mon ? `${d}-${mon}-${y}` : 'NA';
}

/** "22:11:52" from HHmmss (or the HHmmss part of a longer stamp, at `from`). */
export function receiptTime(raw?: string, from = 0): string {
  const x = String(raw || '').replace(/\D/g, '').slice(from);
  return x.length >= 6 ? `${x.slice(0, 2)}:${x.slice(2, 4)}:${x.slice(4, 6)}` : 'NA';
}

/** "NA" for anything empty, like the old receipt. */
export const orNA = (v: unknown) => {
  const s = v == null ? '' : String(v).trim();
  return s || 'NA';
};

export type ReceiptRow = [label: string, value: string];

interface Props {
  visible: boolean;
  ok: boolean;
  /** the switch's words on a refusal */
  message?: string;
  /** the blue name on top — the receiver (card to card) or the merchant */
  name: string;
  /** rows in display order; a row labelled "Card No" gets the UnionPay mark */
  rows: ReceiptRow[];
  /** masked card for the barcode under the panel ('' hides it) */
  cardMask: string;
  /** one line sent with the picture (and alone when the picture cannot be made) */
  shareText: string;
  onDone: () => void;
  /** the bottom button's words (default "Back to Home"); a statement receipt says "Close" like the old dialog */
  doneLabel?: string;
}

export default function PaymentReceipt({ visible, ok, message, name, rows, cardMask, shareText, onDone, doneLabel = 'Back to Home' }: Props) {
  const shotRef = useRef<any>(null);
  if (!visible) return null;
  const onShare = () => shareReceiptImage(shotRef, shareText).catch(() => showToast('Could not share'));
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onDone}>
      <View style={styles.dim}>
        <View style={styles.dialog}>
          <ScrollView showsVerticalScrollIndicator={false}>
            {/* everything the shared picture shows; collapsable={false} keeps it a real native view */}
            <View ref={shotRef} collapsable={false} style={styles.shot}>
            <View style={styles.status}>
              <View style={[styles.mark, { backgroundColor: ok ? '#DDF5E8' : '#FDE3E3' }]}>
                <Icon name={ok ? 'check' : 'close'} size={18} color={ok ? colors.success : colors.error} strokeWidth={2.6} />
              </View>
              <Text style={[styles.statusText, { color: ok ? colors.success : colors.error }]}>{ok ? 'Payment Successful' : 'Failed'}</Text>
            </View>
            {!ok && message ? <Text style={styles.err}>{message}</Text> : null}

            <View style={styles.panel}>
              <Text style={styles.name} numberOfLines={2}>{name || 'NA'}</Text>
              {rows.map(([k, v]) => (
                <View key={k} style={styles.kv}>
                  <Text style={styles.k}>{k}</Text>
                  <View style={styles.vWrap}>
                    {k === 'Card No' && v !== 'NA' ? <Image source={brandLogos.unionClean} style={styles.logo} resizeMode="contain" /> : null}
                    <Text style={styles.v} numberOfLines={1}>{v}</Text>
                  </View>
                </View>
              ))}
            </View>

            {cardMask ? (
              <View style={styles.code}>
                <Barcode value={cardMask.replace(/\W/g, '') || '0'} format="CODE128" height={64} maxWidth={280} singleBarWidth={1.6} />
                <Text style={styles.codeText}>{cardMask}</Text>
              </View>
            ) : null}
            </View>
          </ScrollView>

          <View style={styles.row}>
            <TouchableOpacity style={[styles.btn, styles.ghost]} onPress={onShare} accessibilityRole="button">
              <Text style={[styles.btnText, { color: NAVY }]}>Share</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, styles.solid]} onPress={onDone} accessibilityRole="button">
              <Text style={[styles.btnText, { color: '#fff' }]}>{doneLabel}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: { flex: 1, backgroundColor: 'rgba(10,30,90,0.45)', alignItems: 'center', justifyContent: 'center', padding: spacing.base },
  dialog: { width: '100%', maxWidth: 400, maxHeight: '92%', backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.base },
  shot: { backgroundColor: colors.surface, paddingVertical: spacing.xs },
  status: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.s, marginBottom: spacing.m },
  mark: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  statusText: { fontSize: 16, fontWeight: '800' },
  err: { fontSize: 13, color: colors.error, textAlign: 'center', marginBottom: spacing.m, lineHeight: 18 },
  panel: { backgroundColor: '#F6F7FB', borderRadius: radii.xl, paddingHorizontal: spacing.base, paddingVertical: spacing.base },
  name: { fontSize: 17, fontWeight: '800', color: colors.primary, textAlign: 'center', marginBottom: spacing.m },
  kv: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.m, paddingVertical: 9 },
  k: { fontSize: 14, color: '#9AA3B5' },
  vWrap: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, flexShrink: 1 },
  v: { fontSize: 14.5, fontWeight: '800', color: colors.textBlack, flexShrink: 1, textAlign: 'right' },
  logo: { width: 28, height: 18 },
  code: { alignItems: 'center', marginTop: spacing.base },
  codeText: { fontSize: 17, fontWeight: '800', color: colors.textPrimary, marginTop: spacing.xs, letterSpacing: 0.5 },
  row: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.base },
  btn: { flex: 1, height: 48, borderRadius: radii.cta, alignItems: 'center', justifyContent: 'center' },
  ghost: { backgroundColor: colors.surfaceSelected },
  solid: { backgroundColor: colors.primary },
  btnText: { fontSize: 15, fontWeight: '700' },
});
