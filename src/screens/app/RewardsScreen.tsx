// screens/app/RewardsScreen.tsx — the VAS tab = the customer portal's /my-offers page ("Value Added
// Service"), section by section with the portal's own calls and rules (customer_portal.js):
//   Offers   GET /marketing/offers — stats, search, type filter; each offer with its QR + Activate
//   Cashback GET /marketing/cashback-offers — offers for the customer's country + recent cashback
//            transactions
//   Discount GET /marketing/offers minus the cashback and coupon types (+ recent transactions)
//   Coupon   "Have a coupon?" POST /promotions/coupons/validate { code }, then GET /marketing/coupons;
//            Redeem = validate the offer's code, then POST /marketing/offers/{id}/activate
//   Loyalty  GET /marketing/loyalty/user/{id} + /marketing/loyalty + /qr-codes; 100 points = $1 and
//            Redeem needs at least 100 points (POST /marketing/loyalty/redeem { points })
// Every section loads on its own and shows the server's error with Retry, like the portal.
// Every QR has the portal's Download (PNG to Downloads/AppO) and Print (system print dialog), and
// the Offers tab carries the portal's management: New offer (POST /marketing/offers), Pause
// (PUT /marketing/offers/{id} { status: "paused" }), Activate and Delete (DELETE …/{id}). The web
// table and modals become cards and bottom sheets on the phone.
//
// The VAS tab itself is a grid of six boxes with the client's artwork — Coupon, Offers, WhatsApp,
// Discount, Loyalty, Cashback — each opening its own screen. `only` (OfferScreens.tsx) renders one
// section: back arrow, title, the service's artwork banner, then the portal content above.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import QRCode from 'react-native-qrcode-svg';
import BackButton from '../../components/BackButton';
import Icon, { IconName } from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import { EmptyState, shadow, Skeleton } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { useAppDispatch, useAppSelector } from '../../store';
import { loadSession, money } from '../../store/sessionSlice';
import { Loyalty, Offer, OfferList, OfferTxn, portal } from '../../services/portalApi';
import { BaasError } from '../../api/baas';
import { downloadQr, printQr, QrRef } from '../../utils/qrExport';
import { vasArt, VasKey, vasRatio } from '../../assets/vas';
import { openAppoWhatsApp } from '../../utils/whatsapp';
import { showAlert } from '../../components/AppModal';

export type Tab = 'offers' | 'cashback' | 'discount' | 'coupon' | 'loyalty';
type ListKind = 'cashback' | 'discount' | 'coupon';

/** the portal's tab order; each tab's glyph + colour matches its tile on the Pay tab */
const TABS: { key: Tab; label: string; icon: IconName; bg: string; fg: string }[] = [
  { key: 'offers', label: 'Offers', icon: 'giftFill', bg: '#EEE6FF', fg: '#7B4DFF' },
  { key: 'cashback', label: 'Cashback', icon: 'coinsFill', bg: '#E2F7E9', fg: '#1FAE55' },
  { key: 'discount', label: 'Discount', icon: 'tagFill', bg: '#FFE4E2', fg: '#F03B2E' },
  { key: 'coupon', label: 'Coupon', icon: 'couponFill', bg: '#FFEEDD', fg: '#FF7A00' },
  { key: 'loyalty', label: 'Loyalty', icon: 'starFill', bg: '#FFF3D6', fg: '#F5A300' },
];
const tabInfo = (t: Tab) => TABS.find(x => x.key === t)!;

/** the VAS tab: one box per service, in the client's order, with its artwork as the icon */
const VAS_BOXES: { key: VasKey; label: string; sub: string; route: string }[] = [
  { key: 'coupon', label: 'Coupons', sub: 'Scan. Save. Shop more.', route: 'Coupons' },
  { key: 'offers', label: 'Offers', sub: 'Discover. Save. Pay.', route: 'Offers' },
  // opens AppO's WhatsApp service itself, not an app screen
  { key: 'whatsapp', label: 'WhatsApp Offers', sub: 'Scan. Save. Shop.', route: '' },
  { key: 'discount', label: 'Discounts', sub: 'Scan. Save. Pay less.', route: 'Discounts' },
  { key: 'loyalty', label: 'Loyalty', sub: 'Scan. Earn. Redeem.', route: 'Loyalty' },
  { key: 'cashback', label: 'Cashback', sub: 'Scan. Pay. Earn more.', route: 'Cashback' },
];

/** titles for the single-section screens */
const SCREEN: Record<Tab, { title: string; sub: string }> = {
  offers: { title: 'Offers', sub: 'Special deals from AppO and its partners' },
  cashback: { title: 'Cashback', sub: 'Get money back when you pay at AppO merchants' },
  discount: { title: 'Discounts', sub: 'Merchant discounts available to you' },
  coupon: { title: 'Coupons', sub: 'Check a code and redeem coupons' },
  loyalty: { title: 'Loyalty', sub: 'Your points, tier and rewards' },
};

/* ----------------------------------------------------------- the portal's helpers */

const n0 = (v: unknown) => Number(v ?? 0) || 0;
/** "20%" for a positive value, else "" */
const pct = (v: unknown) => (n0(v) > 0 ? `${n0(v) % 1 === 0 ? n0(v) : v}%` : '');
const TYPE_LABEL: Record<string, string> = {
  cashback: 'Cashback',
  coupon: 'Coupon',
  discount: 'Discount',
  bogo: 'Buy 1 Get 1',
  buy_x_get_y: 'Buy X Get Y',
  bundle: 'Bundle deal',
  tiered: 'Tiered discount',
  spend_save: 'Spend & Save',
  second_pct: '2nd item % off',
};
const typeLabel = (t?: string | null) => TYPE_LABEL[t ?? ''] ?? (t ? t.replace(/_/g, ' ') : 'Offer');
/** a coupon's code is the first word of its name ("MARHABA20 - 20% Off First Order") */
const couponCode = (name?: string | null) => (name ?? '').split(/[\s–-]/)[0] || '';
/** offers without a country are for everyone */
const inCountry = (o: Offer, country?: string | null) =>
  !country || !o.country_code || o.country_code.toUpperCase() === country.toUpperCase();
const shortDate = (d?: string | null) => (d ? d.slice(0, 10) : '—');
const longDate = (d?: string | null) =>
  d && !Number.isNaN(Date.parse(d)) ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const usd = (v: unknown) => money(v, 'USD');
const cap = (s?: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ') : '—');

/** the seven offer types (filter chips, New offer form, explainer card) — the portal's copy */
const OFFER_TYPES = [
  { id: 'bogo', name: 'BOGO', full: 'Buy One Get One Free', blurb: 'Customer buys one item and gets a second of the same free.', fields: ['Item', 'Quantity to buy', 'Quantity free'] },
  { id: 'second_pct', name: 'Buy One Get Second % Off', full: 'Buy One Get Second % Off', blurb: 'The second item comes at a percentage off.', fields: ['Item', 'Discount on second item'] },
  { id: 'bundle', name: 'Bundle Deal', full: 'X for $Y', blurb: 'A fixed price for a fixed quantity — 3 for $10.', fields: ['Quantity', 'Bundle price'] },
  { id: 'spend_save', name: 'Spend & Save', full: 'Spend & Save', blurb: 'Spend over a threshold, save a fixed amount.', fields: ['Spend threshold', 'Amount saved'] },
  { id: 'tiered', name: 'Tiered Discount', full: 'Tiered Discount', blurb: 'The more the basket is worth, the deeper the discount.', fields: ['Tier thresholds', 'Discount per tier'] },
  { id: 'volume', name: 'Volume Discount', full: 'Volume Discount', blurb: 'Discount scales with the number of units bought.', fields: ['Units', 'Discount per step'] },
  { id: 'buy_x_get_y', name: 'Buy X Get Y Free', full: 'Buy X Get Y Free', blurb: 'Buy a quantity of one item, get a quantity of another free.', fields: ['Item bought', 'Item free', 'Quantities'] },
];

/** the portal's `mI`: a 404 "Request failed" means the route is not deployed yet */
function actionError(e: any, what: string): string {
  if (e instanceof BaasError && e.status === 404 && /^Request failed/.test(e.message)) return `${what} isn't available on the server yet.`;
  return e?.message || `${what} failed.`;
}
const kindOf = (o: Offer) => o.offer_type || o.type || '';

const TIER_COLORS: Record<string, { bg: string; fg: string }> = {
  bronze: { bg: '#CD7F32', fg: '#FFFFFF' },
  silver: { bg: '#C0C0C0', fg: '#1F2937' },
  gold: { bg: '#FFD700', fg: '#1F2937' },
  platinum: { bg: '#E5E4E2', fg: '#1F2937' },
};
const tierColor = (t?: string | null) => TIER_COLORS[(t ?? 'bronze').toLowerCase()] ?? TIER_COLORS.bronze;

/** load one section; `key` re-runs it (tab switch, pull to refresh, Retry) */
function useSection<T>(load: () => Promise<T>, key: unknown) {
  const [state, setState] = useState<{ loading: boolean; data: T | null; error: string }>({ loading: true, data: null, error: '' });
  const run = useCallback(async () => {
    setState(s => ({ ...s, loading: true, error: '' }));
    try {
      setState({ loading: false, data: await load(), error: '' });
    } catch (e: any) {
      // no BaaS token (a Mobile PIN sign-in whose BaaS login-sync did not go through) answers 401 "No token" —
      // say what it means instead of the raw server word
      const noBaas = (e as any)?.status === 401 || /no token/i.test(e?.message || '');
      setState({
        loading: false,
        data: null,
        error: noBaas
          ? 'Loyalty and offers are not connected to your sign-in yet. Your AppO bank profile could not be linked with this PIN.'
          : e?.message || 'Could not load offers.',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    run();
  }, [run]);
  return { ...state, reload: run };
}

/* ----------------------------------------------------------- shared pieces */

function Loading({ label = 'Loading offers…' }: { label?: string }) {
  return (
    <View style={{ gap: spacing.m }}>
      <Text style={styles.loadingLabel}>{label}</Text>
      {[0, 1, 2].map(i => (
        <View key={i} style={[styles.card, shadow.card, styles.skelCard]}>
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton width="60%" height={14} />
            <Skeleton width="40%" height={11} />
            <Skeleton width="90%" height={11} />
            <Skeleton width="75%" height={11} />
          </View>
          <Skeleton width={84} height={84} radius={radii.md} />
        </View>
      ))}
    </View>
  );
}

function ErrorCard({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <View style={[styles.card, shadow.card, styles.errorCard]}>
      <Icon name="alert" size={18} color={colors.error} />
      <Text style={styles.errorText}>{text}</Text>
      <TouchableOpacity style={styles.retry} onPress={onRetry}>
        <Icon name="rotate" size={13} color={colors.textPrimary} />
        <Text style={styles.retryText}>Retry</Text>
      </TouchableOpacity>
    </View>
  );
}

function NoOffers({ title = 'No offers available in your country right now', sub = 'Check back soon for new offers!', icon = 'giftFill' as IconName }) {
  return (
    <View style={[styles.card, shadow.card]}>
      <EmptyState icon={icon} title={title} sub={sub} />
    </View>
  );
}

function Chip({ text, tone }: { text: string; tone?: { bg: string; fg: string } }) {
  return (
    <View style={[styles.chip, tone && { backgroundColor: tone.bg }]}>
      <Text style={[styles.chipText, tone && { color: tone.fg }]}>{text}</Text>
    </View>
  );
}

/** bottom sheet — the phone version of the portal's modals */
function Sheet({ visible, title, onClose, children, footer }: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.sheetWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.sheetGrip} />
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle} numberOfLines={2}>{title}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={10} style={styles.sheetClose}>
              <Icon name="close" size={18} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>{children}</ScrollView>
          {footer ? <View style={styles.sheetFoot}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** the portal's QR buttons: Download (PNG) + Print; `compact` = icon-only for the small card QR */
function QrButtons({ qrRef, title, subtitle, toast, compact }: { qrRef: React.MutableRefObject<QrRef>; title: string; subtitle?: string; toast: (t: string) => void; compact?: boolean }) {
  const [busy, setBusy] = useState<'' | 'download' | 'print'>('');
  async function run(kind: 'download' | 'print') {
    setBusy(kind);
    try {
      if (kind === 'download') toast(`QR saved to ${await downloadQr(qrRef.current, title)}`);
      else await printQr(qrRef.current, title, subtitle);
    } catch (e: any) {
      showAlert(kind === 'download' ? 'Download' : 'Print', e?.message || 'Something went wrong.');
    } finally {
      setBusy('');
    }
  }
  return (
    <View style={compact ? styles.qrBtnsCompact : styles.qrBtns}>
      {(['download', 'print'] as const).map(k => (
        <TouchableOpacity
          key={k}
          style={[compact ? styles.qrIconBtn : styles.qrLabelBtn, busy === k && { opacity: 0.5 }]}
          disabled={!!busy}
          onPress={() => run(k)}
          accessibilityLabel={k === 'download' ? 'Download QR' : 'Print QR'}>
          <Icon name={k} size={compact ? 15 : 16} color={colors.textPrimary} strokeWidth={2} />
          {compact ? null : <Text style={styles.qrLabelText}>{busy === k ? '…' : k === 'download' ? 'Download' : 'Print'}</Text>}
        </TouchableOpacity>
      ))}
    </View>
  );
}

/** a QR with the 8 % white quiet zone the portal's export adds, exposing its ref for Download/Print */
function Qr({ value, size, qrRef }: { value: string; size: number; qrRef: React.MutableRefObject<QrRef> }) {
  return (
    <QRCode
      value={value}
      size={size}
      ecl="M"
      quietZone={Math.round(size * 0.08)}
      getRef={(c: any) => {
        qrRef.current = c;
      }}
    />
  );
}

/** the portal's offer QR modal: big QR, subtitle, Download + Print */
function QrSheet({ offer, onClose, toast }: { offer: Offer | null; onClose: () => void; toast: (t: string) => void }) {
  const ref = useRef<QrRef>(null);
  if (!offer) return null;
  const kind = kindOf(offer);
  const value = offer.qr_code || (kind === 'coupon' ? couponCode(offer.name) : '') || offer.id || '';
  const sub = kind === 'coupon' ? `Coupon code ${couponCode(offer.name)}` : offer.merchant_name || offer.summary || offer.description || '';
  return (
    <Sheet visible title={offer.name || 'Offer'} onClose={onClose}>
      {sub ? <Text style={[styles.muted, { textAlign: 'center' }]}>{sub}</Text> : null}
      <View style={styles.qrBig}>
        {value ? <Qr value={value} size={200} qrRef={ref} /> : <Text style={styles.qrEmptyText}>QR not available</Text>}
      </View>
      {value ? <QrButtons qrRef={ref} title={offer.name || 'Offer'} subtitle={sub} toast={toast} /> : null}
    </Sheet>
  );
}

function StatusBadge({ status }: { status?: string | null }) {
  const ok = status === 'active' || status === 'completed';
  return <Chip text={cap(status || 'pending')} tone={ok ? { bg: '#E7F7EF', fg: colors.success } : { bg: '#FFF4DB', fg: '#B7791F' }} />;
}

/** "Recent … transactions" under an offer list (first 8) */
function TxnList({ txns, label }: { txns: OfferTxn[]; label: string }) {
  if (!txns.length) return null;
  return (
    <View style={[styles.card, shadow.card, { marginTop: spacing.m }]}>
      <Text style={styles.cardTitle}>{label}</Text>
      {txns.slice(0, 8).map((t, i) => (
        <View key={t.id ?? i} style={[styles.txn, i % 2 === 1 && styles.txnAlt]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.txnMerchant} numberOfLines={1}>{t.merchant || '—'}</Text>
            <Text style={styles.txnSub} numberOfLines={1}>{[t.city, shortDate(t.date), t.orderId].filter(Boolean).join(' · ')}</Text>
          </View>
          <View style={styles.txnRight}>
            <Text style={styles.txnAmt}>{money(t.amount, t.currency)}</Text>
            <StatusBadge status={t.status} />
          </View>
        </View>
      ))}
    </View>
  );
}

/* ----------------------------------------------------------- offer card */

function OfferCard({ o, kind, toast }: { o: Offer; kind: ListKind; toast: (t: string) => void }) {
  const qrRef = useRef<QrRef>(null);
  const [big, setBig] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const info = tabInfo(kind);
  const isCoupon = kind === 'coupon';
  const code = isCoupon ? couponCode(o.name) : '';
  const badge = pct(o.value) ? `${pct(o.value)} ${kind === 'cashback' ? 'cashback' : 'off'}` : typeLabel(o.type);
  const uses = n0(o.uses ?? o.redemptions);
  const qr = o.qr_code || code || o.id || '';

  async function act() {
    if (!o.id) return;
    setBusy(true);
    setErr('');
    try {
      if (isCoupon && code) {
        const v = await portal.promotions.validateCoupon(code);
        if (!v?.valid) {
          setErr(v?.error || 'Invalid or expired coupon code');
          return;
        }
      }
      const r: any = await portal.marketing.activateOffer(o.id);
      if (r?.success) {
        setDone(true);
        toast(isCoupon ? `Coupon ${code} redeemed — show the QR at checkout.` : 'Offer activated successfully!');
      } else {
        setErr(r?.error || r?.message || (isCoupon ? 'Could not redeem' : 'Could not activate'));
      }
    } catch (e: any) {
      setErr(e?.message || (isCoupon ? 'Could not redeem' : 'Could not activate'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.card, shadow.card, styles.offer]}>
      <View style={styles.offerTop}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.offerName}>{o.name || 'Offer'}</Text>
          <View style={styles.rowWrap}>
            <Chip text={badge} tone={info} />
            {kind === 'discount' && pct(o.value) ? <Chip text={typeLabel(o.type)} /> : null}
          </View>
          {code ? (
            <View style={styles.codeBox}>
              <Text style={styles.codeText}>{code}</Text>
            </View>
          ) : null}
          {o.merchant_name ? <Text style={styles.offerMerchant}>{o.merchant_name}</Text> : null}
          {o.city || o.country_code ? <Text style={styles.offerLoc}>{[o.city, o.country_code].filter(Boolean).join(', ')}</Text> : null}
          {o.description ? <Text style={styles.offerDesc}>{o.description}</Text> : null}
        </View>
        <View style={styles.qrCol}>
          {qr ? (
            <>
              <TouchableOpacity style={styles.qrFrame} onPress={() => setBig(true)} accessibilityLabel="Show QR code">
                <Qr value={qr} size={84} qrRef={qrRef} />
              </TouchableOpacity>
              <QrButtons qrRef={qrRef} title={o.name || 'Offer'} subtitle={code ? `Coupon code ${code}` : o.merchant_name || o.description || ''} toast={toast} compact />
            </>
          ) : (
            <View style={[styles.qrFrame, styles.qrEmpty]}>
              <Text style={styles.qrEmptyText}>QR not available</Text>
            </View>
          )}
        </View>
      </View>

      <View style={[styles.rowWrap, { marginTop: spacing.m }]}>
        {n0(o.min_amount) > 0 ? <Chip text={`Min ${usd(o.min_amount)}`} /> : null}
        {n0(o.max_discount) > 0 ? <Chip text={`Max discount ${usd(o.max_discount)}`} /> : null}
        {kind === 'cashback' && o.redemptions != null ? <Chip text={`${o.redemptions} redemptions`} /> : null}
        {kind === 'discount' && uses > 0 ? <Chip text={`${uses} uses`} /> : null}
        {isCoupon ? (
          <>
            <Chip text={`Used ${o.used_count ?? o.redemptions ?? 0}${o.max_uses ? ` / ${o.max_uses}` : ''}`} />
            {o.end_date ? <Chip text={`Expires ${shortDate(o.end_date)}`} /> : null}
          </>
        ) : null}
      </View>

      <TouchableOpacity
        style={[styles.actBtn, done ? styles.actBtnDone : { backgroundColor: info.fg }, (busy || !o.id) && !done && { opacity: 0.6 }]}
        disabled={busy || done || !o.id}
        onPress={act}>
        {done ? <Icon name="check" size={14} color={colors.success} /> : null}
        <Text style={[styles.actText, done && { color: colors.success }]}>
          {done ? (isCoupon ? 'Redeemed' : 'Activated') : busy ? (isCoupon ? 'Redeeming…' : 'Activating…') : isCoupon ? 'Redeem' : 'Activate'}
        </Text>
      </TouchableOpacity>
      {err ? <Text style={styles.actErr}>{err}</Text> : null}
      {big ? <QrSheet offer={{ ...o, type: o.type || kind }} onClose={() => setBig(false)} toast={toast} /> : null}
    </View>
  );
}

/* ----------------------------------------------------------- New offer (portal "Create offer") */

function NewOfferSheet({ visible, onClose, onCreated }: { visible: boolean; onClose: () => void; onCreated: (name: string) => void }) {
  const user = useAppSelector(st => st.session.user);
  const blank = useCallback(
    () => ({ offer_type: 'bogo', name: '', merchant_name: user?.full_name ?? '', budget: '', duration_days: '30', summary: '', notes: '' }),
    [user?.full_name],
  );
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (visible) {
      setF(blank());
      setErr('');
    }
  }, [visible, blank]);
  const type = OFFER_TYPES.find(t => t.id === f.offer_type);
  const set = (k: keyof typeof f) => (v: string) => setF(p => ({ ...p, [k]: v }));

  async function create() {
    if (!f.name.trim()) {
      setErr('Give the offer a name customers will recognise.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const r: any = await portal.marketing.createOffer({
        offer_type: f.offer_type,
        name: f.name.trim(),
        merchant_name: f.merchant_name.trim(),
        budget: Number(f.budget) || 0,
        duration_days: Number(f.duration_days) || 30,
        summary: f.summary.trim(),
        ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
      });
      if (r?.success === false) throw new Error(r.error || r.message || 'Could not create the offer.');
      onCreated(f.name.trim());
    } catch (e: any) {
      setErr(actionError(e, 'Creating offers'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      title="Create offer"
      onClose={busy ? () => {} : onClose}
      footer={
        <View style={styles.footRow}>
          <TouchableOpacity style={[styles.btnOutline, busy && { opacity: 0.5 }]} disabled={busy} onPress={onClose}>
            <Text style={styles.btnOutlineText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.btnPrimary, busy && { opacity: 0.6 }]} disabled={busy} onPress={create}>
            <Icon name="plus" size={15} color={colors.onPrimary} strokeWidth={2.4} />
            <Text style={styles.btnPrimaryText}>{busy ? 'Creating…' : 'Create offer'}</Text>
          </TouchableOpacity>
        </View>
      }>
      {err ? (
        <View style={[styles.result, { backgroundColor: '#FFECEC', marginTop: 0, marginBottom: spacing.m }]}>
          <Icon name="alert" size={14} color={colors.error} />
          <Text style={[styles.resultText, { color: colors.error }]}>{err}</Text>
        </View>
      ) : null}

      <Text style={styles.formLabel}>Offer type *</Text>
      <View style={styles.typePick}>
        {OFFER_TYPES.map(t => {
          const on = t.id === f.offer_type;
          return (
            <TouchableOpacity key={t.id} style={[styles.typeOpt, on && styles.typeOptOn]} onPress={() => set('offer_type')(t.id)}>
              <Text style={[styles.typeOptText, on && styles.typeOptTextOn]}>{t.name}</Text>
              {t.name !== t.full ? <Text style={[styles.typeOptSub, on && { color: 'rgba(255,255,255,0.85)' }]}>{t.full}</Text> : null}
            </TouchableOpacity>
          );
        })}
      </View>
      {type ? <Text style={styles.hint}>{type.blurb}</Text> : null}

      <Text style={styles.formLabel}>Offer name *</Text>
      <TextInput style={styles.field} value={f.name} onChangeText={set('name')} placeholder="Buy 1 Get 1 Coffee" placeholderTextColor={colors.textHint} />

      <View style={styles.twoCol}>
        <View style={{ flex: 1 }}>
          <Text style={styles.formLabel}>Merchant</Text>
          <TextInput style={styles.field} value={f.merchant_name} onChangeText={set('merchant_name')} placeholderTextColor={colors.textHint} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.formLabel}>Budget</Text>
          <TextInput style={styles.field} value={f.budget} onChangeText={v => set('budget')(v.replace(/[^\d]/g, ''))} keyboardType="number-pad" placeholder="400" placeholderTextColor={colors.textHint} />
        </View>
      </View>
      <Text style={styles.hint}>Over $500 needs super admin sign-off</Text>

      <View style={styles.twoCol}>
        <View style={{ flex: 1 }}>
          <Text style={styles.formLabel}>Runs for (days)</Text>
          <TextInput style={styles.field} value={f.duration_days} onChangeText={v => set('duration_days')(v.replace(/[^\d]/g, ''))} keyboardType="number-pad" placeholderTextColor={colors.textHint} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.formLabel}>Configuration</Text>
          <TextInput style={styles.field} value={f.summary} onChangeText={set('summary')} placeholder="Buy 1, get 1 free" placeholderTextColor={colors.textHint} />
        </View>
      </View>
      {type ? <Text style={styles.hint}>{type.fields.join(' · ')}</Text> : null}

      <Text style={styles.formLabel}>Notes</Text>
      <TextInput
        style={[styles.field, styles.notes]}
        value={f.notes}
        onChangeText={set('notes')}
        multiline
        placeholder="Anything the approver should know."
        placeholderTextColor={colors.textHint}
      />
    </Sheet>
  );
}

/* ----------------------------------------------------------- sections */

/** Cashback · Discount · (the list half of) Coupon */
function OfferListSection({ kind, refreshKey, toast }: { kind: ListKind; refreshKey: number; toast: (t: string) => void }) {
  const country = useAppSelector(s => (s.session.user as any)?.country as string | undefined);
  const load = (): Promise<OfferList> =>
    kind === 'cashback' ? portal.marketing.cashbackOffers() : kind === 'discount' ? portal.marketing.offers() : portal.marketing.coupons();
  const { loading, data, error, reload } = useSection(load, `${kind}:${refreshKey}`);
  if (loading) return <Loading />;
  if (error || !data?.success) return <ErrorCard text={error || 'Could not load offers.'} onRetry={reload} />;
  const all =
    kind === 'discount'
      ? (data.offers ?? []).filter(o => o.type !== 'cashback' && o.type !== 'coupon')
      : (kind === 'coupon' ? data.coupons ?? data.offers : data.offers) ?? [];
  const items = all.filter(o => inCountry(o, country));
  return (
    <View>
      {items.length === 0 ? (
        <NoOffers icon={tabInfo(kind).icon} />
      ) : (
        items.map((o, i) => <OfferCard key={o.id ?? i} o={o} kind={kind} toast={toast} />)
      )}
      <TxnList txns={data.transactions ?? []} label={`Recent ${kind} transactions`} />
    </View>
  );
}

function CouponSection({ refreshKey, toast }: { refreshKey: number; toast: (t: string) => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const info = tabInfo('coupon');

  async function check() {
    const c = code.trim();
    setBusy(true);
    setResult(null);
    try {
      const r = await portal.promotions.validateCoupon(c);
      const cp = r?.coupon;
      if (r?.valid) setResult({ ok: true, text: [`${c} is valid`, pct(cp?.value) && `${pct(cp?.value)} off`, cp?.description].filter(Boolean).join(' · ') });
      else setResult({ ok: false, text: r?.error || 'Invalid or expired coupon code' });
    } catch (e: any) {
      setResult({ ok: false, text: e?.message || 'Could not validate coupon' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <View style={[styles.card, shadow.card, { marginBottom: spacing.m }]}>
        <View style={styles.couponHead}>
          <View style={[styles.couponIcon, { backgroundColor: info.bg }]}>
            <Icon name="couponFill" size={18} color={info.fg} />
          </View>
          <Text style={styles.cardTitle}>Have a coupon?</Text>
        </View>
        <Text style={styles.inputLabel}>Coupon code</Text>
        <View style={styles.couponRow}>
          <TextInput
            value={code}
            onChangeText={t => setCode(t.toUpperCase())}
            autoCapitalize="characters"
            placeholder="Enter coupon code"
            placeholderTextColor={colors.textHint}
            style={styles.input}
          />
          <TouchableOpacity
            style={[styles.checkBtn, { backgroundColor: info.fg }, (busy || !code.trim()) && { opacity: 0.5 }]}
            disabled={busy || !code.trim()}
            onPress={check}>
            <Text style={styles.checkText}>{busy ? 'Checking…' : 'Check code'}</Text>
          </TouchableOpacity>
        </View>
        {result ? (
          <View style={[styles.result, { backgroundColor: result.ok ? '#E7F7EF' : '#FFECEC' }]}>
            <Icon name={result.ok ? 'check' : 'alert'} size={14} color={result.ok ? colors.success : colors.error} />
            <Text style={[styles.resultText, { color: result.ok ? colors.success : colors.error }]}>{result.text}</Text>
          </View>
        ) : null}
      </View>
      <OfferListSection kind="coupon" refreshKey={refreshKey} toast={toast} />
    </View>
  );
}

function OffersSection({ refreshKey, toast }: { refreshKey: number; toast: (t: string) => void }) {
  const [reloads, setReloads] = useState(0);
  const { loading, data, error, reload } = useSection(() => portal.marketing.offers(), `${refreshKey}:${reloads}`);
  const [type, setType] = useState('all');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [qrOffer, setQrOffer] = useState<Offer | null>(null);
  const [creating, setCreating] = useState(false);

  const all = useMemo(() => (data?.success ? data.offers ?? [] : []), [data]);
  const term = q.trim().toLowerCase();
  const shown = all
    .filter(o => type === 'all' || kindOf(o) === type)
    .filter(o => !term || [o.name, o.merchant_name, o.summary || o.description].some(v => (v ?? '').toLowerCase().includes(term)));
  const active = all.filter(o => o.status === 'active').length;
  const typesInUse = new Set(all.map(kindOf)).size;
  const redeemed = all.reduce((s, o) => s + n0(o.redemptions ?? o.redeemed), 0);
  const volume = all.reduce((s, o) => s + n0(o.budget ?? o.total_volume), 0);

  /** active → Pause (PUT status paused); anything else → Activate */
  async function toggle(o: Offer) {
    if (!o.id) return;
    const pausing = o.status === 'active';
    setBusy(o.id);
    setMsg('');
    try {
      const r: any = pausing ? await portal.marketing.updateOffer(o.id, { status: 'paused' }) : await portal.marketing.activateOffer(o.id);
      if (r?.success === false) throw new Error(r.error || r.message || (pausing ? 'Could not pause the offer.' : 'Could not activate the offer.'));
      toast(pausing ? `Offer paused — ${o.name}` : `Offer activated — ${o.name}`);
      setReloads(n => n + 1);
    } catch (e: any) {
      setMsg(actionError(e, pausing ? 'Pausing offers' : 'Activating offers'));
    } finally {
      setBusy('');
    }
  }

  function confirmDelete(o: Offer) {
    showAlert('Delete this offer?', `${o.name} will be removed. This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (!o.id) return;
          setBusy(o.id);
          setMsg('');
          try {
            const r: any = await portal.marketing.deleteOffer(o.id);
            if (r?.success === false) throw new Error(r.error || r.message || 'Could not delete the offer.');
            toast(`Offer deleted — ${o.name}`);
            setReloads(n => n + 1);
          } catch (e: any) {
            setMsg(actionError(e, 'Deleting offers'));
          } finally {
            setBusy('');
          }
        },
      },
    ]);
  }

  const stats: { label: string; value: string; icon: IconName; tone: string }[] = [
    { label: 'Active offers', value: String(active), icon: 'giftFill', tone: '#4F46E5' },
    { label: 'Offer types in use', value: String(typesInUse), icon: 'tagFill', tone: '#7B4DFF' },
    { label: 'Total redemptions', value: redeemed.toLocaleString('en-US'), icon: 'check', tone: '#1FAE55' },
    { label: 'Transaction volume', value: usd(volume), icon: 'chartFill', tone: '#FF7A00' },
  ];

  return (
    <View>
      <View style={styles.stats}>
        {stats.map(s => (
          <View key={s.label} style={[styles.stat, shadow.card]}>
            <Icon name={s.icon} size={18} color={s.tone} />
            <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>{s.value}</Text>
            <Text style={styles.statLabel} numberOfLines={1}>{s.label}</Text>
          </View>
        ))}
      </View>

      <View style={[styles.card, shadow.card, { marginTop: spacing.m }]}>
        <View style={styles.allHead}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>All offers</Text>
            <Text style={styles.muted}>{all.length} across every type</Text>
          </View>
          <TouchableOpacity style={styles.retry} onPress={reload} disabled={loading}>
            <Icon name="rotate" size={13} color={colors.textPrimary} />
            <Text style={styles.retryText}>Refresh</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity style={[styles.btnPrimary, styles.newOffer]} onPress={() => setCreating(true)}>
          <Icon name="plus" size={15} color={colors.onPrimary} strokeWidth={2.4} />
          <Text style={styles.btnPrimaryText}>New offer</Text>
        </TouchableOpacity>
        <View style={styles.search}>
          <Icon name="search" size={16} color={colors.textIconGrey} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search offers…" placeholderTextColor={colors.textHint} style={styles.searchInput} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typeRow}>
          {[{ id: 'all', name: 'All' }, ...OFFER_TYPES].map(t => {
            const on = type === t.id;
            const count = t.id === 'all' ? all.length : all.filter(o => kindOf(o) === t.id).length;
            return (
              <TouchableOpacity key={t.id} style={[styles.typeChip, on && styles.typeChipOn]} onPress={() => setType(t.id)}>
                <Text style={[styles.typeText, on && styles.typeTextOn]}>{t.name}</Text>
                <View style={[styles.typeCount, on && styles.typeCountOn]}>
                  <Text style={[styles.typeCountText, on && { color: colors.onPrimary }]}>{count}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        {msg ? <Text style={styles.actErr}>{msg}</Text> : null}
      </View>

      <View style={{ marginTop: spacing.m }}>
        {loading ? (
          <Loading />
        ) : error || !data?.success ? (
          <ErrorCard text={error || 'Could not load offers.'} onRetry={reload} />
        ) : shown.length === 0 ? (
          <NoOffers title="No offers of this type" sub="Create one and it will appear here." />
        ) : (
          shown.map((o, i) => {
            const kind = kindOf(o);
            const typeName = OFFER_TYPES.find(t => t.id === kind)?.name ?? cap(kind);
            const on = o.status === 'active';
            const rowBusy = busy === o.id;
            return (
              <View key={o.id ?? i} style={[styles.card, shadow.card, styles.offer]}>
                <View style={styles.offerTop}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.offerName}>{o.name}</Text>
                    {o.merchant_name ? <Text style={styles.offerMerchant}>{o.merchant_name}</Text> : null}
                    <View style={[styles.rowWrap, { marginTop: 6 }]}>
                      <Chip text={typeName} tone={tabInfo('offers')} />
                      <StatusBadge status={o.status} />
                    </View>
                  </View>
                  <TouchableOpacity style={styles.qrBtn} onPress={() => setQrOffer(o)} accessibilityLabel="Offer QR code">
                    <Icon name="qrFill" size={16} color={colors.textPrimary} />
                    <Text style={styles.qrBtnText}>QR</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.offerDesc}>{o.summary || o.description || '—'}</Text>
                <View style={styles.kv}>
                  <View style={styles.kvItem}>
                    <Text style={styles.kvLabel}>Volume</Text>
                    <Text style={styles.kvValue}>{usd(n0(o.budget ?? o.total_volume))}</Text>
                  </View>
                  <View style={styles.kvItem}>
                    <Text style={styles.kvLabel}>Redeemed</Text>
                    <Text style={styles.kvValue}>{n0(o.redemptions ?? o.redeemed).toLocaleString('en-US')}</Text>
                  </View>
                  <View style={styles.kvItem}>
                    <Text style={styles.kvLabel}>Valid until</Text>
                    <Text style={styles.kvValue}>{longDate(o.valid_until || o.end_date)}</Text>
                  </View>
                </View>
                <View style={styles.rowActions}>
                  <TouchableOpacity
                    style={[styles.rowBtn, on ? styles.rowBtnPause : { backgroundColor: tabInfo('offers').fg }, rowBusy && { opacity: 0.6 }]}
                    disabled={rowBusy}
                    onPress={() => toggle(o)}>
                    <Icon name={on ? 'pause' : 'play'} size={14} color={on ? '#B7791F' : colors.onPrimary} strokeWidth={2.4} />
                    <Text style={[styles.rowBtnText, on && { color: '#B7791F' }]}>{rowBusy ? '…' : on ? 'Pause' : 'Activate'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.rowBtn, styles.rowBtnDanger, rowBusy && { opacity: 0.6 }]} disabled={rowBusy} onPress={() => confirmDelete(o)}>
                    <Icon name="trash" size={14} color={colors.error} strokeWidth={2.2} />
                    <Text style={[styles.rowBtnText, { color: colors.error }]}>Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}
        {!loading && !error && data?.success ? (
          <Text style={styles.foot}>
            Showing <Text style={styles.footStrong}>{shown.length}</Text> of <Text style={styles.footStrong}>{all.length}</Text> offers
          </Text>
        ) : null}
      </View>

      {/* the portal's "The seven offer types" */}
      <View style={[styles.card, shadow.card, { marginTop: spacing.m }]}>
        <Text style={styles.cardTitle}>The seven offer types</Text>
        <Text style={styles.muted}>What each one asks for</Text>
        {OFFER_TYPES.map(t => (
          <View key={t.id} style={styles.typeBox}>
            <Text style={styles.typeBoxName}>{t.name}</Text>
            <Text style={styles.typeBoxBlurb}>{t.blurb}</Text>
            <View style={[styles.rowWrap, { marginTop: 6 }]}>
              {t.fields.map(x => (
                <Chip key={x} text={x} tone={tabInfo('offers')} />
              ))}
            </View>
          </View>
        ))}
      </View>

      <NewOfferSheet
        visible={creating}
        onClose={() => setCreating(false)}
        onCreated={name => {
          setCreating(false);
          toast(`Offer created — ${name} is live.`);
          setReloads(n => n + 1);
        }}
      />
      <QrSheet offer={qrOffer} onClose={() => setQrOffer(null)} toast={toast} />
    </View>
  );
}

function LoyaltySection({ refreshKey, toast }: { refreshKey: number; toast: (t: string) => void }) {
  const dispatch = useAppDispatch();
  const userId = useAppSelector(s => s.session.user?.id ?? '');
  const [reloads, setReloads] = useState(0);
  const { loading, data, error, reload } = useSection(
    async () => {
      const [mine, programme, codes] = await Promise.all([
        portal.marketing.userLoyalty(userId),
        portal.marketing.loyalty().catch(() => null),
        portal.qrCodes().catch(() => []),
      ]);
      const q = codes.find(c => c.linked_method === 'loyalty');
      const qr = q ? (typeof q.qr_data === 'string' && q.qr_data) || q.qr_string || '' : '';
      return { mine: mine as Loyalty, programme: programme as any, qr };
    },
    `${userId}:${refreshKey}:${reloads}`,
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const loyaltyQrRef = useRef<QrRef>(null);

  if (loading) return <Text style={styles.loadingLabel}>Loading loyalty…</Text>;
  if (error || !data?.mine) return <ErrorCard text={error || 'Could not load loyalty.'} onRetry={reload} />;

  const v = data.mine;
  const perDollar = data.programme?.points_per_dollar ?? 1;
  const pts = v.points_balance ?? 0;
  const worth = Number(v.redeem_value ?? pts / 100);
  const tiers: any[] = [...(data.programme?.tiers ?? [])].sort((a, b) => (a.from ?? 0) - (b.from ?? 0));
  const from = tiers.find(t => t.id === v.tier)?.from ?? 0;
  const toNext = v.points_to_next_tier ?? 0;
  const span = pts + toNext - from;
  const progress = v.next_tier && span > 0 ? Math.min(100, ((pts - from) / span) * 100) : 100;
  const history: any[] = v.transactions ?? [];
  const tone = tierColor(v.tier);
  const canRedeem = pts >= 100;

  async function redeem() {
    setBusy(true);
    setMsg(null);
    try {
      const r: any = await portal.marketing.redeem(pts);
      if (r?.success) {
        const text = r.message || `Redeemed ${r.points_redeemed ?? pts} points (${usd(r.cash_value ?? worth)}).`;
        setMsg({ ok: true, text });
        toast(text);
        setReloads(n => n + 1);
        dispatch(loadSession());
      } else {
        setMsg({ ok: false, text: r?.error || r?.message || 'Could not redeem points' });
      }
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message || 'Could not redeem points' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <View style={[styles.card, shadow.card]}>
        <View style={styles.loTop}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={styles.loPointsRow}>
              <Icon name="starFill" size={22} color="#F5A300" />
              <Text style={styles.loPoints}>{pts.toLocaleString('en-US')} pts</Text>
            </View>
            <Text style={styles.loSub}>
              Earn {perDollar} {perDollar === 1 ? 'point' : 'points'} per $1 · Worth {usd(worth)} · 100 points = $1
              {pts < 100 ? ' · Minimum 100 points to redeem' : ''}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            <View style={[styles.tierChip, { backgroundColor: tone.bg }]}>
              <Text style={[styles.tierChipText, { color: tone.fg }]}>{v.tier_label || v.tier || 'Bronze'} status</Text>
            </View>
            <View style={styles.multBadge}>
              <Text style={styles.multText}>{v.multiplier ?? 1}× earning</Text>
            </View>
          </View>
        </View>
        <PrimaryButton
          title={busy ? 'Redeeming…' : 'Redeem points'}
          variant="signup"
          onPress={redeem}
          disabled={busy || !canRedeem}
          style={{ marginTop: spacing.base }}
        />
        <View style={styles.bar}>
          <View style={[styles.barFill, { width: `${Math.max(0, progress)}%` }]} />
        </View>
        <Text style={styles.loNext}>
          {v.next_tier ? `${toNext.toLocaleString('en-US')} points to ${cap(v.next_tier)}` : 'Top tier reached 🎉'}
        </Text>
        {msg ? (
          <View style={[styles.result, { backgroundColor: msg.ok ? '#E7F7EF' : '#FFECEC' }]}>
            <Text style={[styles.resultText, { color: msg.ok ? colors.success : colors.error }]}>{msg.text}</Text>
          </View>
        ) : null}
      </View>

      <View style={[styles.card, shadow.card, styles.loQr]}>
        <View style={styles.qrFrame}>
          {data.qr ? (
            <Qr value={data.qr} size={100} qrRef={loyaltyQrRef} />
          ) : (
            <View style={styles.qrEmptyBox}>
              <Text style={styles.qrEmptyText}>No loyalty QR yet</Text>
            </View>
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.cardTitle}>Loyalty QR Code</Text>
          <Text style={styles.muted}>Scan at checkout to earn points on this program</Text>
          {data.qr ? <QrButtons qrRef={loyaltyQrRef} title="Loyalty QR Code" subtitle="Scan to earn loyalty points" toast={toast} /> : null}
        </View>
      </View>

      {tiers.length > 0 ? (
        <View style={[styles.card, shadow.card, { marginTop: spacing.m }]}>
          <Text style={styles.cardTitle}>Tiers</Text>
          <View style={styles.tiers}>
            {tiers.map((t, i) => {
              const c = tierColor(t.id);
              const mine = t.id === v.tier;
              return (
                <View key={t.id ?? i} style={[styles.tier, mine && styles.tierOn]}>
                  <View style={[styles.tierChip, { backgroundColor: c.bg, alignSelf: 'flex-start' }]}>
                    <Text style={[styles.tierChipText, { color: c.fg }]}>{t.label}</Text>
                  </View>
                  <Text style={styles.tierFrom}>{(t.from ?? 0).toLocaleString('en-US')}+ points</Text>
                  <Text style={styles.tierMult}>{t.multiplier ?? 1}× points</Text>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      <View style={[styles.card, shadow.card, { marginTop: spacing.m }]}>
        <Text style={styles.cardTitle}>Loyalty History</Text>
        {history.length === 0 ? (
          <EmptyState icon="history" title="No loyalty transactions yet" />
        ) : (
          history.slice(0, 10).map((h, i) => {
            const p = Number(h.points ?? h.amount ?? 0);
            return (
              <View key={h.id ?? i} style={[styles.txn, i % 2 === 1 && styles.txnAlt]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.txnMerchant} numberOfLines={1}>{h.description || h.type || 'Loyalty'}</Text>
                  <Text style={styles.txnSub}>{shortDate(h.date || h.created_at)}</Text>
                </View>
                <Text style={[styles.txnAmt, { color: p >= 0 ? colors.success : colors.error }]}>
                  {p >= 0 ? '+' : ''}
                  {p.toLocaleString('en-US')} pts
                </Text>
              </View>
            );
          })
        )}
      </View>
    </View>
  );
}

/* ----------------------------------------------------------- screen */

export default function RewardsScreen({ only }: { only?: Tab } = {}) {
  const navigation = useNavigation<any>();
  // the banner gets explicit pixels — a percentage width + aspectRatio rendered it square
  const { width: winW } = useWindowDimensions();
  const bannerW = Math.round(winW - spacing.base * 2);
  // two boxes per row; the art gets explicit pixels (a %-width + aspectRatio Image mis-sizes on Fabric)
  const boxW = Math.floor((bannerW - spacing.m) / 2);
  const artW = boxW - 16;
  const artH = Math.round(artW / 2.13);
  const dispatch = useAppDispatch();
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [toastText, setToastText] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const toast = useCallback((t: string) => {
    setToastText(t);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastText(''), 3000);
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setRefreshKey(k => k + 1);
    await dispatch(loadSession());
    setRefreshing(false);
  }, [dispatch]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={only ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} /> : undefined}>
        {only ? (
          <View style={styles.singleHead}>
            <BackButton />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title} numberOfLines={1}>{SCREEN[only].title}</Text>
              <Text style={styles.subtitle} numberOfLines={1}>{SCREEN[only].sub}</Text>
            </View>
          </View>
        ) : (
          <View style={styles.singleHead}>
            <BackButton home />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title} numberOfLines={1}>Value Added Service</Text>
              <Text style={styles.subtitle} numberOfLines={2}>Cashback, discounts, coupons and loyalty rewards.</Text>
            </View>
          </View>
        )}

        {only ? (
          <>
            <View style={[styles.bannerWrap, shadow.card]}>
              <Image source={vasArt[only]} style={{ width: bannerW, height: Math.round(bannerW / vasRatio[only]) }} resizeMode="cover" />
            </View>
            <View key={only}>
              {only === 'offers' ? <OffersSection refreshKey={refreshKey} toast={toast} /> : null}
              {only === 'cashback' ? <OfferListSection kind="cashback" refreshKey={refreshKey} toast={toast} /> : null}
              {only === 'discount' ? <OfferListSection kind="discount" refreshKey={refreshKey} toast={toast} /> : null}
              {only === 'coupon' ? <CouponSection refreshKey={refreshKey} toast={toast} /> : null}
              {only === 'loyalty' ? <LoyaltySection refreshKey={refreshKey} toast={toast} /> : null}
            </View>
          </>
        ) : (
          <View style={styles.vasGrid}>
            {VAS_BOXES.map(b => (
              <TouchableOpacity
                key={b.key}
                style={[styles.vasBox, shadow.card, { width: boxW }]}
                activeOpacity={0.85}
                onPress={() => (b.key === 'whatsapp' ? openAppoWhatsApp() : navigation.navigate(b.route))}>
                <View style={[styles.vasArtWrap, { width: artW, height: artH }]}>
                  <Image source={vasArt[b.key]} style={{ width: artW, height: artH }} resizeMode="contain" />
                </View>
                <Text style={styles.vasLabel} numberOfLines={1}>{b.label}</Text>
                <Text style={styles.vasSub} numberOfLines={1}>{b.sub}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      {toastText ? (
        <View style={styles.toast} pointerEvents="none">
          <Icon name="check" size={16} color={colors.onPrimary} />
          <Text style={styles.toastText}>{toastText}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F1F5FF' },
  body: { padding: spacing.base, paddingBottom: spacing.giant2 },

  headerWrap: { paddingTop: spacing.s, marginBottom: spacing.base },
  singleHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingTop: spacing.s, marginBottom: spacing.base },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.3 },
  subtitle: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },

  // six 2-column boxes: white card radius 16, the artwork on top, label + tagline
  vasGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.m },
  vasBox: { backgroundColor: colors.surface, borderRadius: 16, padding: 8, paddingBottom: 10 },
  vasArtWrap: { borderRadius: 10, overflow: 'hidden', backgroundColor: '#FFFFFF' },
  vasLabel: { fontSize: 13.5, fontWeight: '800', color: colors.textPrimary, marginTop: 8, marginLeft: 2 },
  vasSub: { fontSize: 11, color: colors.textSecondary, marginTop: 1, marginLeft: 2 },
  bannerWrap: { borderRadius: 16, overflow: 'hidden', backgroundColor: '#FFFFFF', marginBottom: spacing.m },

  heroWrap: { borderRadius: radii.card, marginBottom: spacing.s },
  hero: { borderRadius: radii.card, padding: spacing.base, overflow: 'hidden' },
  heroGlow: { position: 'absolute', right: -40, top: -50, width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,0.12)' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  heroBadge: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  heroTier: { color: colors.textOnBrandMuted, fontSize: 12, fontWeight: '700' },
  heroPoints: { color: colors.onPrimary, fontSize: 26, fontWeight: '800', marginTop: 1 },
  heroPointsUnit: { fontSize: 13, fontWeight: '600', color: colors.textOnBrandMuted },
  heroAction: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: radii.chip, paddingHorizontal: 10, height: 30 },
  heroActionText: { color: colors.onPrimary, fontSize: 11, fontWeight: '800' },
  progress: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)', marginTop: spacing.base, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: '#F4B400' },
  heroHint: { color: colors.textOnBrandMuted, fontSize: 11, marginTop: spacing.s },

  tabsScroll: { marginTop: spacing.s, marginBottom: spacing.m, marginHorizontal: -spacing.base },
  tabs: { gap: spacing.s, paddingHorizontal: spacing.base, paddingVertical: spacing.s },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, borderRadius: radii.chip, backgroundColor: colors.surface, paddingHorizontal: 14 },
  tabText: { fontSize: 13, color: colors.textInput, fontWeight: '700' },
  tabTextOn: { color: colors.onPrimary },

  card: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base },
  cardTitle: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  muted: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  loadingLabel: { fontSize: 12, color: colors.textSecondary, fontWeight: '600' },
  skelCard: { flexDirection: 'row', gap: spacing.m, alignItems: 'center' },

  errorCard: { alignItems: 'center', gap: spacing.s },
  errorText: { fontSize: 13, color: colors.error, textAlign: 'center', fontWeight: '600' },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: colors.borderAlt, borderRadius: radii.chip, paddingHorizontal: 12, height: 32 },
  retryText: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },

  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  chip: { backgroundColor: '#EEF1F6', borderRadius: radii.chip, paddingHorizontal: 9, paddingVertical: 4 },
  chipText: { fontSize: 10.5, fontWeight: '700', color: colors.textSecondary },

  offer: { marginBottom: spacing.m },
  offerTop: { flexDirection: 'row', gap: spacing.m },
  offerName: { fontSize: 15, fontWeight: '800', color: colors.textPrimary, lineHeight: 20 },
  codeBox: { alignSelf: 'flex-start', marginTop: 8, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#FF7A00', borderRadius: radii.sm, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: '#FFF6EC' },
  codeText: { fontSize: 13, fontWeight: '800', color: '#FF7A00', letterSpacing: 1 },
  offerMerchant: { fontSize: 12.5, color: colors.textPrimary, fontWeight: '600', marginTop: 6 },
  offerLoc: { fontSize: 11.5, color: colors.textSecondary, marginTop: 2 },
  offerDesc: { fontSize: 12, color: colors.textInput, marginTop: 6, lineHeight: 17 },
  qrCol: { alignItems: 'center' },
  qrFrame: { padding: 6, backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.borderSubtle },
  qrEmpty: { width: 92, height: 92, alignItems: 'center', justifyContent: 'center' },
  qrEmptyBox: { width: 96, height: 96, alignItems: 'center', justifyContent: 'center' },
  qrEmptyText: { fontSize: 10.5, color: colors.textSecondary, textAlign: 'center' },
  actBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 38, borderRadius: radii.chip, marginTop: spacing.m },
  actBtnDone: { backgroundColor: '#E7F7EF' },
  actText: { fontSize: 13, fontWeight: '800', color: colors.onPrimary },
  actErr: { fontSize: 11.5, color: colors.error, marginTop: 6, textAlign: 'center' },

  txn: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: 10, paddingHorizontal: 6, borderRadius: radii.sm },
  txnAlt: { backgroundColor: '#F7F9FD' },
  txnMerchant: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  txnSub: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  txnRight: { alignItems: 'flex-end', gap: 4 },
  txnAmt: { fontSize: 13, fontWeight: '800', color: colors.textPrimary },

  couponHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  couponIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  inputLabel: { fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.base, marginBottom: 6 },
  couponRow: { flexDirection: 'row', gap: spacing.s },
  input: { flex: 1, height: 44, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, fontSize: 14, color: colors.textInput, backgroundColor: colors.surface },
  checkBtn: { height: 44, borderRadius: radii.lg, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  checkText: { color: colors.onPrimary, fontSize: 13, fontWeight: '800' },
  result: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radii.lg, padding: spacing.m, marginTop: spacing.m },
  resultText: { flex: 1, fontSize: 12, fontWeight: '600' },

  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  stat: { width: '48.5%', backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.m, gap: 2 },
  statValue: { fontSize: 18, fontWeight: '800', color: colors.textPrimary, marginTop: 4 },
  statLabel: { fontSize: 11, color: colors.textSecondary, fontWeight: '600' },
  allHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, height: 42, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, marginTop: spacing.m },
  searchInput: { flex: 1, fontSize: 13.5, color: colors.textInput, paddingVertical: 0 },
  typeRow: { gap: spacing.s, paddingTop: spacing.m },
  typeChip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, borderRadius: radii.chip, backgroundColor: '#EEF1F6', paddingHorizontal: 12 },
  typeChipOn: { backgroundColor: '#7B4DFF' },
  typeText: { fontSize: 12, fontWeight: '700', color: colors.textInput },
  typeTextOn: { color: colors.onPrimary },
  typeCount: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  typeCountOn: { backgroundColor: 'rgba(255,255,255,0.25)' },
  typeCountText: { fontSize: 10, fontWeight: '800', color: colors.textSecondary },
  qrBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 30, borderRadius: radii.chip, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: 10, alignSelf: 'flex-start' },
  qrBtnText: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  qrOpen: { alignItems: 'center', gap: spacing.s, marginTop: spacing.m, padding: spacing.m, borderRadius: radii.lg, backgroundColor: '#F7F9FD' },
  kv: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
  kvItem: { flex: 1, backgroundColor: '#F4F7FD', borderRadius: radii.md, padding: spacing.s },
  kvLabel: { fontSize: 10.5, color: colors.textSecondary, fontWeight: '600' },
  kvValue: { fontSize: 12.5, fontWeight: '800', color: colors.textPrimary, marginTop: 2 },
  foot: { fontSize: 12, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.s },
  footStrong: { fontWeight: '800', color: colors.textPrimary },

  loTop: { flexDirection: 'row', gap: spacing.m },
  loPointsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  loPoints: { fontSize: 26, fontWeight: '800', color: colors.textPrimary, letterSpacing: -0.5 },
  loSub: { fontSize: 11.5, color: colors.textSecondary, marginTop: 4, lineHeight: 16 },
  tierChip: { borderRadius: radii.chip, paddingHorizontal: 10, paddingVertical: 4 },
  tierChipText: { fontSize: 11.5, fontWeight: '800' },
  multBadge: { borderRadius: radii.chip, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: '#EEF1F6' },
  multText: { fontSize: 10.5, fontWeight: '800', color: colors.textSecondary },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#EEF1F6', marginTop: spacing.base, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: '#F5A300' },
  loNext: { fontSize: 12, color: colors.textSecondary, marginTop: 6 },
  loQr: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, marginTop: spacing.m },
  tiers: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginTop: spacing.m },
  tier: { width: '48.5%', borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.borderSubtle, padding: spacing.m },
  tierOn: { borderColor: colors.primary, backgroundColor: '#F5F8FF' },
  tierFrom: { fontSize: 13, fontWeight: '800', color: colors.textPrimary, marginTop: 8 },
  tierMult: { fontSize: 11.5, color: colors.textSecondary, marginTop: 2 },

  qrBtns: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
  qrBtnsCompact: { flexDirection: 'row', gap: 6, marginTop: 6 },
  qrIconBtn: { width: 38, height: 30, borderRadius: radii.sm, borderWidth: 1, borderColor: colors.borderAlt, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  qrLabelBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 34, borderRadius: radii.chip, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: 12, backgroundColor: colors.surface },
  qrLabelText: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  qrBig: { alignSelf: 'center', marginTop: spacing.base, padding: spacing.s, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderSubtle, backgroundColor: colors.surface },

  sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(10,20,40,0.45)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '90%', paddingBottom: spacing.base },
  sheetGrip: { alignSelf: 'center', width: 42, height: 5, borderRadius: 3, backgroundColor: '#D5DBE6', marginTop: 8 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingHorizontal: spacing.base, paddingTop: spacing.m },
  sheetTitle: { flex: 1, fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  sheetClose: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#EEF1F6', alignItems: 'center', justifyContent: 'center' },
  sheetBody: { paddingHorizontal: spacing.base, paddingTop: spacing.m, paddingBottom: spacing.base, alignItems: 'stretch' },
  sheetFoot: { paddingHorizontal: spacing.base, paddingTop: spacing.s, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle },
  footRow: { flexDirection: 'row', gap: spacing.s },
  btnOutline: { flex: 1, height: 46, borderRadius: radii.chip, borderWidth: 1, borderColor: colors.borderAlt, alignItems: 'center', justifyContent: 'center' },
  btnOutlineText: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  btnPrimary: { flex: 1, flexDirection: 'row', gap: 6, height: 46, borderRadius: radii.chip, backgroundColor: '#7B4DFF', alignItems: 'center', justifyContent: 'center' },
  btnPrimaryText: { fontSize: 14, fontWeight: '800', color: colors.onPrimary },
  newOffer: { flex: 0, height: 40, marginTop: spacing.m },

  formLabel: { fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.m, marginBottom: 6 },
  field: { height: 44, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, fontSize: 14, color: colors.textInput, backgroundColor: colors.surface },
  notes: { height: 76, paddingTop: 10, textAlignVertical: 'top' },
  hint: { fontSize: 11, color: colors.textSecondary, marginTop: 5 },
  twoCol: { flexDirection: 'row', gap: spacing.s },
  typePick: { gap: 6 },
  typeOpt: { borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderAlt, paddingHorizontal: spacing.m, paddingVertical: 9 },
  typeOptOn: { backgroundColor: '#7B4DFF', borderColor: '#7B4DFF' },
  typeOptText: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  typeOptTextOn: { color: colors.onPrimary },
  typeOptSub: { fontSize: 11, color: colors.textSecondary, marginTop: 1 },

  rowActions: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
  rowBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 38, borderRadius: radii.chip },
  rowBtnPause: { backgroundColor: '#FFF4DB' },
  rowBtnDanger: { backgroundColor: '#FFECEC' },
  rowBtnText: { fontSize: 13, fontWeight: '800', color: colors.onPrimary },
  typeBox: { borderRadius: radii.lg, backgroundColor: '#F7F9FD', padding: spacing.m, marginTop: spacing.s },
  typeBoxName: { fontSize: 13.5, fontWeight: '800', color: colors.textPrimary },
  typeBoxBlurb: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },

  toast: { position: 'absolute', left: spacing.base, right: spacing.base, bottom: spacing.xl, flexDirection: 'row', alignItems: 'center', gap: spacing.s, backgroundColor: colors.success, borderRadius: radii.lg, paddingHorizontal: spacing.base, paddingVertical: spacing.m },
  toastText: { flex: 1, color: colors.onPrimary, fontSize: 13, fontWeight: '700' },
});
