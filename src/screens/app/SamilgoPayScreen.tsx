// screens/app/SamilgoPayScreen.tsx — the old Kotlin app's Pay screen (PayActivity + AppoCodeFragment /
// AppoNfcFragment), for a Samilgo (Mobile PIN) session. User 2026-10-05: *"phir payment kaisy hogi jaisi
// sy old sy uthao"*.
//
// What the old app does — and this screen does the same, call for call:
//   tabs "Appo Code" · "Appo NFC"
//   Appo Code: "Pay Vendor" → barcode → "Tap to view payment code" → QR → the card row
//     (UnionPay Wallet (last digits) · Default payment method · View · $ balance · PreAuth Bal)
//     mobile_app_cust_enq (already in the session) → decrypt_cms_card_num → umps_cpqrc_generation
//     → QR = trxInfo.emvCpqrcPayload[0], barcode = trxInfo.barcodeCpqrcPayload[0]
//   There is no amount entry and no PIN here: the merchant scans the code, the switch pushes
//   `push_additional_processing_data` over the WebSocket, the customer sees merchant · Amount · Currency with
//   Reject / Accept, and umps_additional_processing_result (`REJECTED` / `CONTINUING`) answers it. The
//   receipt is approved only on msgResponse.responseCode == "00"; anything else is shown as Failed with the
//   switch's own words — this screen never claims a payment it was not told about.
//   Appo NFC (old AppoNfcFragment, 2026-10-07 user: "scan qr, barcode main nfc ka button hai wahan sy bhi banda
//   transaction kar sakta hai"): the SAME code + barcode + WebSocket Accept/Reject, for the card the phone's
//   default HCE token belongs to (else the default card), plus the tap itself: when a token is provisioned the
//   LUK keys are topped up (`umps_replenish_token_luk` -> SDK) and the phone answers the terminal natively
//   (ApduService); when none is, "Set up Tap to Pay" provisions the card (`decrypt_cms_card_num` ->
//   `umps_token_request` -> SDK cardProvision) - the old app's Confirm-on-My-Cards provisioning, offered here.
//
// Styled in the app's own tokens (white cards, navy, primary blue), structure from the old layouts.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import QRCode from 'react-native-qrcode-svg';
import Barcode from 'react-native-barcode-svg';
import BackButton from '../../components/BackButton';
import Icon from '../../components/Icon';
import WalletCard from '../../components/WalletCard';
import CardUnmaskSheet from '../../components/CardUnmaskSheet';
import { shadow } from '../../components/ui';
import { showAlert, showToast } from '../../components/AppModal';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { loadSemProfile } from '../../store/authSlice';
import { homeCard as pickHomeCard, isDefaultCard, isInactive } from '../../services/superapp';
import { AdditionalProcessingPush, answerPayment, clearPan, CustomerQr, generateCustomerQr, PaymentOutcome } from '../../services/cards';
import { openUpiSocket, SocketState } from '../../services/upiSocket';
import * as hce from '../../services/hce';
import PaymentReceipt, { orNA, receiptDate, receiptTime } from '../../components/PaymentReceipt';
import { awardXp } from '../../services/loyalty';
import { allowedCards } from '../../services/superapp';
import type { CardSummary } from '../../api/types';
import type { AppStackParamList } from '../../navigation/types';
import * as bio from '../../services/biometric';
import { useT } from '../../i18n';

/** ISO numeric → letters for the receipt (840 → USD); letters pass through. */
function currencyCode(v?: string): string {
  const c = String(v || '').trim();
  const map: Record<string, string> = { '840': 'USD', '590': 'PAB', '604': 'PEN', '978': 'EUR', '156': 'CNY', '356': 'INR' };
  return map[c] || orNA(c);
}

/** "10" / "1000" (cents) → "10.00", like the client's receipt. */
function amount2(v?: string | number): string {
  const s = String(v ?? '').trim();
  if (!s) return 'NA';
  const n = Number(s);
  return Number.isFinite(n) ? n.toFixed(2) : s;
}

type Props = NativeStackScreenProps<AppStackParamList, 'PayCode'>;
type Tab = 'code' | 'nfc';

const NAVY = '#0A1E5A';

export default function SamilgoPayScreen({ navigation, route }: Props) {
  const { width } = useWindowDimensions();
  const profile = useAppSelector(s => s.auth.profile);
  const dispatch = useAppDispatch();
  const picked = pickHomeCard(profile);
  const homeCard = picked.card;
  const [tab, setTab] = useState<Tab>(route.params?.tab === 'nfc' ? 'nfc' : 'code');

  // Appo NFC: what the phone can do, and which provisioned token (if any) is the default
  const [nfc, setNfc] = useState<{ status: hce.HceStatus | null; token: hce.HceToken | null; card: CardSummary | null }>({
    status: null,
    token: null,
    card: null,
  });
  const [nfcBusy, setNfcBusy] = useState<string | null>(null);
  const t = useT();
  // "Verify to pay": a fingerprint / screen-lock check arms the HCE cardholder-verified window (5 min, native
  // Hce.CDCVM_WINDOW_MS); a tap inside it tells the terminal the cardholder was verified, like the old app did
  const VERIFY_MS = 5 * 60 * 1000;
  const [verifiedAt, setVerifiedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const verifiedLeft = verifiedAt ? Math.max(0, verifiedAt + VERIFY_MS - now) : 0;
  useEffect(() => {
    if (!verifiedAt) return;
    const h = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(h);
  }, [verifiedAt]);
  useEffect(() => {
    if (verifiedAt && verifiedLeft === 0) setVerifiedAt(null);
  }, [verifiedAt, verifiedLeft]);
  const verifyToPay = async () => {
    const st = await bio.status();
    if (!st.deviceLock) {
      showAlert(t('Verify to pay'), t('Set a fingerprint or a screen lock on your phone first, so only you can approve taps.'));
      return;
    }
    try {
      await bio.verifyUser(t('Verify to pay'), t('Then hold your phone near the card terminal'));
      await hce.setCardholderVerified(true);
      setNow(Date.now());
      setVerifiedAt(Date.now());
    } catch (e: any) {
      if (e?.code !== 'CANCELLED') showAlert(t('Verify to pay'), e?.message || t('Verification failed.'));
    }
  };
  // old: the NFC tab pays with the card the HCE default token belongs to, else the API default card
  const card = tab === 'nfc' && nfc.card ? nfc.card : homeCard;

  const [stage, setStage] = useState<'idle' | 'pan' | 'qr' | 'ready' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<CustomerQr | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [socket, setSocket] = useState<SocketState>('closed');
  const [push, setPush] = useState<AdditionalProcessingPush | null>(null);
  const [answering, setAnswering] = useState(false);
  const [receipt, setReceipt] = useState<(PaymentOutcome & { push: AdditionalProcessingPush }) | null>(null);
  const [unmaskOpen, setUnmaskOpen] = useState(false);
  const pushRef = useRef<AdditionalProcessingPush | null>(null);

  // the old fragments fetch the code once per screen (qrCodeApiCalled flag) — no refresh timer
  const load = useCallback(async () => {
    if (!profile || !card) return;
    setError(null);
    let at: 'pan' | 'qr' = 'pan';
    try {
      setStage('pan');
      const pan = await clearPan(profile, card);
      at = 'qr';
      setStage('qr');
      setCode(await generateCustomerQr(profile, pan));
      setStage('ready');
    } catch (e: any) {
      // name the step, so "which call failed" is on the screen (card number vs the UnionPay QR service)
      const step = at === 'pan' ? 'Card number' : 'Payment code (UnionPay)';
      setError(`${step}: ${e?.message || 'the payment code could not be generated.'}`);
      setStage('error');
    }
  }, [profile, card]);

  useEffect(() => {
    load();
  }, [load]);

  const askedDefault = useRef(false);
  const askDefaultApp = () =>
    showAlert('Default NFC App', 'Please select SuperApp as the default NFC payment app, so the card terminal can read your card when you tap.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'OK', onPress: () => hce.openDefaultPaymentSettings() },
    ]);

  const readNfc = useCallback(async () => {
    const st = await hce.status();
    const list = st.ready ? await hce.tokens(true) : [];
    const token = list.find(t => t.isDefault) || list[0] || null;
    const mine = allowedCards(profile);
    const pan = String(token?.maskedRealPan || '').toLowerCase();
    const tokenCard = token ? mine.find(c => String(c.mask_card_num).toLowerCase() === pan) || null : null;
    setNfc({ status: st, token, card: tokenCard });
    // old NFCTapFragment.isDefaultHCEApp(): not the phone's tap-to-pay app → ask once per visit to pick it
    if (st.nfc && st.nfcEnabled && st.ready && !st.defaultPaymentApp && !askedDefault.current) {
      askedDefault.current = true;
      askDefaultApp();
    }
    // old updateUi(): top the token's limited-use keys up when the SDK asks for it
    if (token && tokenCard) {
      try {
        const n = await hce.syncKeysForCard(tokenCard, token.tokenId);
        if (n > 0) showToast('Successfully Updated');
      } catch (e: any) {
        showToast(`LUK : ${e?.message || 'keys could not be refreshed'}`);
      }
    }
  }, [profile]);

  useEffect(() => {
    if (tab === 'nfc') readNfc();
  }, [tab, readNfc]);

  // coming back from the NFC settings: read the default-app state again
  useEffect(() => {
    if (tab !== 'nfc') return;
    const sub = AppState.addEventListener('change', st => {
      if (st === 'active') readNfc();
    });
    return () => sub.remove();
  }, [tab, readNfc]);

  const setUpTapToPay = async () => {
    if (!profile || !homeCard) return;
    setNfcBusy('Setting up tap to pay...');
    try {
      // fresh card data first: card_token_info decides between "reinstall / delete the switch token" and a
      // brand-new token request — a stale profile is what produced "Card Already Provisoned! (88)"
      const r = await dispatch(loadSemProfile());
      const freshList: CardSummary[] = loadSemProfile.fulfilled.match(r) ? ((r.payload as any)?.card_list ?? []) : [];
      const fresh = freshList.find(c => c.card_ref_num === homeCard.card_ref_num) || homeCard;
      await hce.provisionFromCard(profile, fresh);
      showToast('Tap to pay is ready on this phone');
      await readNfc();
    } catch (e: any) {
      showAlert('Tap to Pay setup failed', e?.message || 'Tap to pay could not be set up.');
    } finally {
      setNfcBusy(null);
    }
  };

  // the push channel lives as long as the screen does (old: openWebSocket in onCreate, disconnect in onDestroyView)
  useEffect(() => {
    if (!profile || !card) return;
    const s = openUpiSocket(p => {
      // one pending request at a time, like the old non-cancelable dialog
      if (pushRef.current) return;
      pushRef.current = p;
      setPush(p);
    }, setSocket);
    return () => s.close();
  }, [profile, card]);

  const answer = async (accept: boolean) => {
    const p = pushRef.current;
    if (!p) return;
    setAnswering(true);
    try {
      const out = await answerPayment(p, accept);
      setReceipt({ ...out, push: p });
      if (accept && out.approved) {
        awardXp({
          transactionId: out.msgId || out.trxInfo?.retrievalReferenceNumber || out.timeStamp,
          amount: p.txn_amount,
          currency: /^[A-Z]{3}$/.test(String(p.txn_currency || '')) ? p.txn_currency : 'USD',
          paymentType: 'card_payment',
          merchantName: p.merchant_name,
        });
      }
    } catch (e: any) {
      setReceipt({ approved: false, responseMsg: e?.message || 'Payment could not be confirmed.', push: p });
    } finally {
      setAnswering(false);
      setPush(null);
      pushRef.current = null;
    }
  };

  const closeReceipt = () => {
    setReceipt(null);
    // the old receipt's Close finishes the activity and Home refreshes the balance
    navigation.goBack();
  };

  const qrSize = Math.min(width - spacing.xl * 4, 250);
  const last = (card?.mask_card_num || '').slice(-8);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>Pay</Text>
        <View style={styles.back} />
      </View>

      {/* the old two-segment tab bar */}
      <View style={styles.tabs}>
        {(['code', 'nfc'] as Tab[]).map(t => (
          <TouchableOpacity
            key={t}
            style={[styles.tab, tab === t && styles.tabOn]}
            onPress={() => setTab(t)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}>
            <Text style={[styles.tabText, tab === t && styles.tabTextOn]}>{t === 'code' ? 'Appo Code' : 'Appo NFC'}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {!card ? (
          <View style={[styles.card, shadow.card, { alignItems: 'center' }]}>
            <Text style={styles.h}>No card to pay with</Text>
            <Text style={styles.sub}>Your AppO card shows up here once it is issued.</Text>
          </View>
        ) : isInactive(card) ? (
          <View style={[styles.card, shadow.card, { alignItems: 'center' }]}>
            <Text style={styles.h}>Card Inactive</Text>
            <Text style={styles.sub}>Your card is inactive. Please activate your card to continue using Appopay services.</Text>
          </View>
        ) : (
          <View style={[styles.card, shadow.card]}>
            <Text style={styles.h}>Pay Vendor</Text>

            {stage === 'ready' && code ? (
              <>
                {code.barcode ? (
                  <View style={styles.barcode}>
                    <Barcode value={code.barcode} format="CODE128" height={60} maxWidth={width - spacing.xl * 4} singleBarWidth={1.3} />
                    <Text style={styles.barcodeText}>{code.barcode}</Text>
                  </View>
                ) : null}
                <Text style={styles.tapHint}>{revealed ? 'Show this code to the vendor' : 'Tap to view payment code'}</Text>
                <Pressable style={styles.qrBox} onPress={() => setRevealed(v => !v)} accessibilityRole="button" accessibilityLabel="Payment code">
                  {revealed ? (
                    <QRCode value={code.qr} size={qrSize} />
                  ) : (
                    <View style={[styles.qrHidden, { width: qrSize, height: qrSize }]}>
                      <Icon name="qr" size={54} color={colors.primary} />
                    </View>
                  )}
                </Pressable>
              </>
            ) : stage === 'error' ? (
              <View style={{ alignItems: 'center', paddingVertical: spacing.xl }}>
                <Text style={styles.err}>{error}</Text>
                <TouchableOpacity style={styles.retry} onPress={load} accessibilityRole="button">
                  <Text style={styles.retryText}>Try again</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={{ alignItems: 'center', paddingVertical: spacing.huge }}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.sub}>{stage === 'pan' ? 'Fetching card number...' : 'Generating QR code...'}</Text>
              </View>
            )}

            {tab === 'nfc' ? (
              <View style={styles.nfc}>
                <Icon name="wallet" size={22} color={colors.primary} />
                <Text style={styles.nfcText}>Tap To Pay</Text>
                {!nfc.status ? (
                  <ActivityIndicator color={colors.primary} style={styles.nfcSpin} />
                ) : !nfc.status.nfc ? (
                  <Text style={styles.sub}>This phone has no NFC. Pay with the code above instead.</Text>
                ) : !nfc.status.nfcEnabled ? (
                  <Text style={styles.sub}>Turn on NFC in your phone's Settings, then come back to this screen.</Text>
                ) : !nfc.status.ready ? (
                  <Text style={styles.sub}>{nfc.status.error || 'Tap to pay could not start on this phone.'}</Text>
                ) : nfc.token ? (
                  <>
                    {verifiedLeft > 0 ? (
                      <>
                        <View style={styles.verified}>
                          <Icon name="check" size={14} color={colors.success} strokeWidth={2.4} />
                          <Text style={styles.verifiedText}>
                            {t('Verified')} · {Math.floor(verifiedLeft / 60000)}:{String(Math.floor((verifiedLeft % 60000) / 1000)).padStart(2, '0')}
                          </Text>
                        </View>
                        <Text style={styles.sub}>
                          {t('Hold your phone near the card terminal.')}{'\n'}
                          {nfc.token.maskedRealPan || ''}
                          {nfc.token.luks ? ` · ${t('{n} taps left', { n: nfc.token.luks })}` : ''}
                        </Text>
                      </>
                    ) : (
                      <>
                        <Text style={styles.sub}>
                          {t('Verify it is you, then hold your phone near the card terminal.')}{'\n'}
                          {nfc.token.maskedRealPan || ''}
                          {nfc.token.luks ? ` · ${t('{n} taps left', { n: nfc.token.luks })}` : ''}
                        </Text>
                        <TouchableOpacity style={[styles.retry, styles.verifyBtn]} onPress={verifyToPay} accessibilityRole="button">
                          <Icon name="fingerprint" size={18} color="#fff" strokeWidth={1.9} />
                          <Text style={styles.retryText}>{t('Verify to pay')}</Text>
                        </TouchableOpacity>
                      </>
                    )}
                    {!nfc.status.defaultPaymentApp ? (
                      <>
                        <Text style={styles.err}>SuperApp is not your default tap-to-pay app, so the terminal cannot read this card.</Text>
                        <TouchableOpacity style={styles.retry} onPress={() => hce.openDefaultPaymentSettings()} accessibilityRole="button">
                          <Text style={styles.retryText}>Make SuperApp default</Text>
                        </TouchableOpacity>
                      </>
                    ) : null}
                  </>
                ) : (
                  <>
                    <Text style={styles.sub}>Add your card to this phone to pay by tapping the terminal.</Text>
                    <TouchableOpacity style={styles.retry} onPress={setUpTapToPay} disabled={!!nfcBusy} accessibilityRole="button">
                      {nfcBusy ? <ActivityIndicator color="#fff" /> : <Text style={styles.retryText}>Set up Tap to Pay</Text>}
                    </TouchableOpacity>
                  </>
                )}
              </View>
            ) : null}
          </View>
        )}

        {card ? (
          <>
            {/* the old card row: UnionPay Wallet (***1234) · Default payment method · View · balance; tap = View Card Details */}
            <WalletCard card={card} isDefault={isDefaultCard(profile, card)} onPress={() => setUnmaskOpen(true)} />
            <Text style={styles.methodNote}>
              {last ? `Card ending ${last.slice(-4)} · ` : ''}Default payment method{socket === 'open' ? ' · Listening for the vendor' : socket === 'connecting' ? ' · Connecting…' : ''}
            </Text>
          </>
        ) : null}
      </ScrollView>

      <CardUnmaskSheet visible={unmaskOpen} profile={profile} card={card} onClose={() => setUnmaskOpen(false)} />

      {/* the merchant scanned the code: Accept / Reject (old dialog_additional_processing, not cancelable) */}
      <Modal visible={!!push} transparent animationType="fade">
        <View style={styles.dim}>
          <View style={styles.dialog}>
            <Text style={styles.dTitle} numberOfLines={2}>{push?.merchant_name || 'Vendor'}</Text>
            <Text style={styles.dLine}>Amount: {push?.txn_amount}</Text>
            <Text style={styles.dLine}>Currency: {push?.txn_currency}</Text>
            {answering ? (
              <View style={{ alignItems: 'center', marginTop: spacing.xl, gap: spacing.s }}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.sub}>Please wait, confirming payment...</Text>
              </View>
            ) : (
              <View style={styles.row}>
                <TouchableOpacity style={[styles.btn, styles.ghost]} onPress={() => answer(false)} accessibilityRole="button">
                  <Text style={[styles.btnText, { color: colors.error }]}>Reject</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btn, styles.solid]} onPress={() => answer(true)} accessibilityRole="button">
                  <Text style={[styles.btnText, { color: '#fff' }]}>Accept</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* the receipt (old layout_payment, the client's design): approved only on responseCode "00" */}
      <PaymentReceipt
        visible={!!receipt}
        ok={!!receipt?.approved}
        message={receipt?.responseMsg || receipt?.responseCode || 'The payment was not approved.'}
        name={receipt?.push.merchant_name || 'Merchant'}
        rows={[
          // the client's receipt (Moe's screenshot): exactly these rows, in this order
          ['Transaction No', orNA(receipt?.msgId || receipt?.trxInfo?.qrcVoucherNo || receipt?.timeStamp)],
          ['Transaction Time', receiptTime(receipt?.timeStamp, 8)],
          ['Transaction Date', receiptDate(receipt?.timeStamp, 'ymd')],
          ['Currency', currencyCode(receipt?.trxInfo?.trxCurrency || receipt?.push.txn_currency)],
          ['Sender Name', orNA((profile?.cust_name || '').replace(/\s+/g, ' ').trim())],
          ['Transaction Type', orNA(receipt?.trxInfo?.txnType || (tab === 'nfc' ? 'NFC' : 'QR PAYMENT'))],
          ['Card No', orNA(card?.mask_card_num)],
          ['Voucher No', orNA(receipt?.trxInfo?.qrcVoucherNo)],
          ['Trade Refrence No', orNA(receipt?.trxInfo?.retrievalReferenceNumber)],
          ['Tracing No', orNA(receipt?.trxInfo?.settlementKey?.systemTraceAuditNumber)],
          ['Amount', amount2(receipt?.trxInfo?.trxAmt || receipt?.push.txn_amount)],
        ]}
        cardMask={card?.mask_card_num || ''}
        shareText={`${receipt?.approved ? 'Paid' : 'Payment failed'} · ${receipt?.push.merchant_name} · ${receipt?.push.txn_currency} ${receipt?.push.txn_amount}${receipt?.timeStamp ? ` · Ref ${receipt.timeStamp}` : ''}`}
        onDone={closeReceipt}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '800', color: colors.textBlack },
  tabs: { flexDirection: 'row', marginHorizontal: spacing.base, padding: 4, borderRadius: radii.cta, backgroundColor: '#E3EEFF' },
  tab: { flex: 1, height: 40, borderRadius: radii.xxl, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.primary },
  tabText: { fontSize: 13, fontWeight: '800', color: NAVY },
  tabTextOn: { color: '#fff' },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },
  card: { backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl, marginTop: spacing.base },
  h: { fontSize: 16, fontWeight: '800', color: NAVY, textAlign: 'center' },
  sub: { fontSize: 12.5, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.s, lineHeight: 18 },
  barcode: { alignItems: 'center', marginTop: spacing.base },
  barcodeText: { fontSize: 11, color: colors.textSecondary, marginTop: 4, letterSpacing: 1.5 },
  tapHint: { fontSize: 12.5, fontWeight: '700', color: colors.primary, textAlign: 'center', marginTop: spacing.base },
  qrBox: { alignSelf: 'center', marginTop: spacing.m, padding: spacing.m, borderRadius: radii.xl, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.borderSubtle },
  qrHidden: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3F6FC', borderRadius: radii.lg },
  err: { fontSize: 13, color: colors.error, textAlign: 'center', marginTop: spacing.s, lineHeight: 18 },
  retry: { marginTop: spacing.base, paddingHorizontal: 20, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  retryText: { color: '#fff', fontWeight: '700' },
  verifyBtn: { flexDirection: 'row', gap: spacing.s },
  verified: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.s, backgroundColor: '#E7F7EF', borderRadius: radii.chip, paddingHorizontal: spacing.m, paddingVertical: 4 },
  verifiedText: { color: colors.success, fontSize: 12.5, fontWeight: '800' },
  nfc: { alignItems: 'center', marginTop: spacing.xl, paddingTop: spacing.base, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle },
  nfcSpin: { marginTop: spacing.s },
  nfcText: { fontSize: 14, fontWeight: '800', color: NAVY, marginTop: spacing.xs },
  methodNote: { fontSize: 11.5, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.s },
  dim: { flex: 1, backgroundColor: 'rgba(10,30,90,0.45)', alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  dialog: { width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radii.card, padding: spacing.xl, alignItems: 'stretch' },
  dTitle: { fontSize: 17, fontWeight: '800', color: NAVY, textAlign: 'center' },
  dLine: { fontSize: 14, fontWeight: '600', color: colors.textPrimary, textAlign: 'center', marginTop: spacing.s },
  mark: { alignSelf: 'center', width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.m },
  amount: { fontSize: 24, fontWeight: '800', color: NAVY, textAlign: 'center', marginTop: spacing.s },
  rows: { marginTop: spacing.base, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.m, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderSubtle },
  k: { fontSize: 12.5, color: colors.textSecondary },
  v: { fontSize: 12.5, fontWeight: '700', color: colors.textPrimary, flexShrink: 1, textAlign: 'right' },
  row: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.xl },
  btn: { flex: 1, height: 48, borderRadius: radii.cta, alignItems: 'center', justifyContent: 'center' },
  ghost: { backgroundColor: colors.surfaceSelected },
  solid: { backgroundColor: colors.primary },
  btnText: { fontSize: 15, fontWeight: '700' },
});
