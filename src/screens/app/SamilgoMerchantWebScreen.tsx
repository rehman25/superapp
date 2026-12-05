// screens/app/SamilgoMerchantWebScreen.tsx — the old Kotlin app's QRUrlFragment: a UnionPay "UPI_STANDARD" URL
// QR opens UnionPay's own H5 checkout in a WebView, and the app steps in at three points of that page's flow.
//
//   user agent "UnionPay/1.0 39990296"           — the page recognises the AppO wallet
//   URL containing "redirectUrl"                 → mobile_app_gen_cust_auth_code → load
//                                                  <redirectUrl>?respCode=00&userAuthCode=<code>
//   URL containing "pushOrder"                   → GET it; the body is the next URL to load
//   URL containing "pay?"                        → the default card's clear PAN → umps_order_verify
//                                                  {pay_order_info = text after "pay?"} → "Paid to <merchantName>"
//                                                  PIN → umps_mpqrc_payment_url → receipt
//
// Only `msgResponse.responseCode == "00"` shows the receipt as paid; a refusal is shown with the switch's
// words, like the old "Status : Error" dialog. An SSL error is never bypassed (the WebView refuses it).

import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BackButton from '../../components/BackButton';
import TransactionPinPrompt from '../../components/TransactionPinPrompt';
import MerchantReceipt from '../../components/MerchantReceipt';
import { showAlert } from '../../components/AppModal';
import { colors, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { loadSemProfile } from '../../store/authSlice';
import { clearPan } from '../../services/cards';
import { custAuthCode, MerchantPayResult, payOrder, UNIONPAY_USER_AGENT, verifyOrder } from '../../services/merchantPay';
import { awardXp } from '../../services/loyalty';
import { defaultCard, walletCurrency } from '../../services/superapp';
import type { AppStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<AppStackParamList, 'MerchantPayWeb'>;

export default function SamilgoMerchantWebScreen({ navigation, route }: Props) {
  const dispatch = useAppDispatch();
  const profile = useAppSelector(s => s.auth.profile);
  const card = defaultCard(profile);
  const senderName = String(profile?.cust_name || '').replace(/\s+/g, ' ').trim();

  // the old cleanAndDecodeUrl only strips whitespace
  const [uri, setUri] = useState(() => route.params.url.replace(/\s+/g, ''));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [result, setResult] = useState<MerchantPayResult | null>(null);
  const ctx = useRef<{ pan?: string; payUrl?: string; order?: Record<string, any> }>({});
  /** URLs the app itself decided to load — let them through once so an intercept cannot loop */
  const allowOnce = useRef(new Set<string>());

  const go = (next: string) => {
    allowOnce.current.add(next);
    setUri(next);
  };

  const onRedirect = useCallback(
    async (url: string) => {
      if (!profile) return;
      const m = /[?&]redirectUrl=([^&]+)/.exec(url);
      if (!m) return;
      const redirect = decodeURIComponent(m[1]);
      try {
        setBusy('Please wait...');
        const code = await custAuthCode(profile);
        go(`${redirect}${redirect.includes('?') ? '&' : '?'}respCode=00&userAuthCode=${encodeURIComponent(code)}`);
      } catch (e: any) {
        showAlert('Status : Error', e?.message || 'UnionPay sign-in could not be completed.');
      } finally {
        setBusy(null);
      }
    },
    [profile],
  );

  const onPushOrder = useCallback(async (url: string) => {
    setBusy('Please wait...');
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UNIONPAY_USER_AGENT } });
      const next = (await res.text()).trim();
      go(res.ok && /^https?:\/\//i.test(next) ? next : url);
    } catch {
      go(url);
    } finally {
      setBusy(null);
    }
  }, []);

  const onPay = useCallback(
    async (url: string) => {
      if (!profile) return;
      if (!card) return showAlert('Status : Error', 'No default card found');
      ctx.current.payUrl = url;
      try {
        setBusy('Please wait...');
        const pan = ctx.current.pan || (await clearPan(profile, card));
        ctx.current.pan = pan;
        setBusy('Verifying order...');
        ctx.current.order = await verifyOrder({ profile, pan, payUrl: url });
        setBusy(null);
        setPinOpen(true);
      } catch (e: any) {
        setBusy(null);
        showAlert('Status : Error', e?.message || 'The order could not be verified.');
      }
    },
    [profile, card],
  );

  const pay = async (pin: string) => {
    setPinOpen(false);
    const { pan, payUrl, order } = ctx.current;
    if (!profile || !pan || !payUrl || !order) return;
    setBusy('Processing payment...');
    try {
      const r = await payOrder({ profile, pan, payUrl, order, pin });
      if (r.ok) {
        setResult(r);
        const t = r.trxInfo || {};
        awardXp({
          transactionId: r.msgInfo?.msgID || t.retrievalReferenceNumber,
          amount: t.trxAmt ?? order.trxAmt ?? 0,
          currency: /^[A-Z]{3}$/.test(String(t.trxCurrency || '')) ? t.trxCurrency : 'USD',
          paymentType: 'qr_payment',
          merchantName: t.merchantName,
        });
      }
      else showAlert('Status : Error', r.message || 'Payment failed');
    } catch (e: any) {
      showAlert('Status : Error', e?.message || 'Payment failed');
    } finally {
      setBusy(null);
    }
  };

  const done = () => {
    setResult(null);
    dispatch(loadSemProfile());
    navigation.navigate('Tabs', { screen: 'Home' } as any);
  };

  const order = ctx.current.order || {};
  const amt = Number(result?.trxInfo?.trxAmt ?? order.trxAmt);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>Pay to Merchant</Text>
        <View style={styles.back} />
      </View>

      <View style={{ flex: 1 }}>
        <WebView
          source={{ uri }}
          userAgent={UNIONPAY_USER_AGENT}
          javaScriptEnabled
          javaScriptCanOpenWindowsAutomatically
          domStorageEnabled
          cacheEnabled={false}
          mixedContentMode="always"
          setSupportMultipleWindows={false}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          onShouldStartLoadWithRequest={req => {
            const url = req.url;
            if (allowOnce.current.has(url)) {
              allowOnce.current.delete(url);
              return true;
            }
            if (url.includes('redirectUrl')) {
              onRedirect(url);
              return false;
            }
            if (url.includes('pushOrder')) {
              onPushOrder(url);
              return false;
            }
            if (url.includes('pay?')) {
              onPay(url);
              return false;
            }
            return true;
          }}
          onError={e => showAlert('Status : Error', e.nativeEvent.description || 'The page could not be loaded.')}
        />
        {loading || busy ? (
          <View style={styles.overlay} pointerEvents="none">
            <ActivityIndicator color={colors.primary} />
            {busy ? <Text style={styles.busyText}>{busy}</Text> : null}
          </View>
        ) : null}
      </View>

      <TransactionPinPrompt
        visible={pinOpen}
        title={order.merchantName ? `Paid to ${order.merchantName}` : 'Paid to Merchant'}
        onCancel={() => setPinOpen(false)}
        onConfirm={pay}
      />

      <MerchantReceipt
        result={result}
        merchantName={String(result?.trxInfo?.merchantName || order.merchantName || 'Merchant')}
        merchantId={String(result?.trxInfo?.merchantID || order.merchantID || '')}
        terminalId={String(order.terminalID || '')}
        senderName={senderName}
        maskedCard={card?.mask_card_num || ''}
        total={Number.isFinite(amt) ? amt.toFixed(2) : '0.00'}
        tip={0}
        currency={walletCurrency(card?.wallet_info) || 'USD'}
        onDone={done}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F6F7FB' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, paddingHorizontal: spacing.base },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceCircle, alignItems: 'center', justifyContent: 'center' },
  barTitle: { fontSize: 16, fontWeight: '800', color: colors.textBlack },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(246,247,251,0.6)' },
  busyText: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.m },
});
