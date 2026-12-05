// screens/app/TravelScreen.tsx — AppO Travel, the four steps of Moe's slide "The customer travel experience":
//   01 Discover (Travel)  → 02 Select (TravelSelect) → 03 Pay (TravelPay) → 04 Confirm / bill (TravelDone)
// User 2026-11-01: "jaisa picture main hai waisa banana hai … search wali cheez nahi … tab category, select and pay and bill".
//
// Golden rule: the slide is structure only — the look is the app's own (tokens, BackButton, white cards, blue CTA).
// ⚠️ Honest-data rule: no travel supplier API is connected, so the catalogue is `data/travel.ts` SAMPLE data, every
// item carries a "Sample" chip, and the payment step calls nothing — the bill says plainly that no money was taken.
// When the supplier lands, swap the data source and wire TravelPay's confirm to the real booking + payment calls.

import React, { useCallback, useRef, useState } from 'react';
import { BackHandler, Image, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StackActions, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import Icon from '../../components/Icon';
import BackButton from '../../components/BackButton';
import PrimaryButton from '../../components/PrimaryButton';
import { shadow } from '../../components/ui';
import { colors, radii, spacing } from '../../theme';
import { brandLogos } from '../../assets/home';
import { useT } from '../../i18n';
import { openAppoWhatsApp } from '../../utils/whatsapp';
import { shareReceiptImage } from '../../utils/shareReceipt';
import { TRAVEL_ITEMS, travelItem, travelTab, TravelTab, usd } from '../../data/travel';
import { HotelSearchScreen } from './HotelScreens';
import { FlightSearchScreen } from './FlightScreens';

export type { TravelTab };

const NAVY = '#0A1E5A';
const BLUE = '#1E6BFF';
const BG = '#F6F7FB';

type PayMethod = 'card' | 'appo' | 'other';
const METHOD_LABEL: Record<PayMethod, string> = { card: 'Bank card', appo: 'AppO account', other: 'Other method' };

function SampleChip({ light }: { light?: boolean }) {
  const t = useT();
  return (
    <View style={[styles.sample, light && styles.sampleLight]}>
      <Text style={[styles.sampleText, light && { color: '#FFFFFF' }]}>{t('Sample')}</Text>
    </View>
  );
}

function Shade({ w, h }: { w: number; h: number }) {
  return (
    <Svg width={w} height={h} style={styles.abs}>
      <Defs>
        <LinearGradient id="sh" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0.3" stopColor="#0A1E5A" stopOpacity="0" />
          <Stop offset="1" stopColor="#0A1E5A" stopOpacity="0.85" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width={w} height={h} fill="url(#sh)" />
    </Svg>
  );
}

/* ================================================================== 01 Discover */

/** Hotels (HotelScreens.tsx) and Flights (FlightScreens.tsx) run on the travel API; every other service is still the
 *  sample flow below. */
export default function TravelScreen() {
  const route = useRoute<any>();
  const tab = route.params?.tab;
  if (tab === 'hotels') return <HotelSearchScreen />;
  if (tab === 'flights') return <FlightSearchScreen />;
  return <TravelServiceScreen />;
}

function TravelServiceScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const t = useT();
  const { width } = useWindowDimensions();
  // one service per screen (Moe 2026-11-01: "every service has its own flow") — no tabs to hop between services
  const tab: TravelTab = route.params?.tab || 'flights';
  const def = travelTab(tab);
  const items = TRAVEL_ITEMS.filter(i => i.tab === tab);
  const heroW = width - spacing.base * 2;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>{t(def.label)}</Text>
        <View style={{ width: 42 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {/* hero — opens the first item */}
        <TouchableOpacity
          activeOpacity={0.9}
          style={[styles.hero, { width: heroW }]}
          onPress={() => items[0] && navigation.navigate('TravelSelect', { id: items[0].id })}>
          <Image source={def.photo} style={{ width: heroW, height: 170 }} resizeMode="cover" resizeMethod="resize" fadeDuration={0} />
          <Shade w={heroW} h={170} />
          <View style={styles.heroText}>
            <View style={styles.heroIcon}>
              <Icon name={def.icon} size={18} color={BLUE} />
            </View>
            <Text style={styles.heroTitle}>{t(def.hero)}</Text>
            <Text style={styles.heroSub}>{t(def.pitch)}</Text>
          </View>
          <View style={styles.heroGo}>
            <Icon name="chevron" size={16} color={NAVY} strokeWidth={2.6} />
          </View>
        </TouchableOpacity>

        {/* this service's items */}
        <Text style={styles.section}>{t(def.listTitle)}</Text>
        {items.map(it => {
          const from = Math.min(...it.options.map(o => o.price));
          return (
            <TouchableOpacity
              key={it.id}
              style={[styles.itemCard, shadow.card]}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('TravelSelect', { id: it.id })}>
              <Image source={it.photo} style={styles.itemPhoto} resizeMode="cover" resizeMethod="resize" fadeDuration={0} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.itemTitle} numberOfLines={1}>{it.title}</Text>
                <Text style={styles.itemPlace} numberOfLines={1}>{it.place}</Text>
                <View style={styles.itemFoot}>
                  <Text style={styles.itemPrice}>{t('from {price}', { price: usd(from) })}</Text>
                  <SampleChip />
                </View>
              </View>
              <Icon name="chevron" size={16} color={colors.textTertiary} strokeWidth={2.2} />
            </TouchableOpacity>
          );
        })}

        <View style={styles.waBand}>
          <Icon name="whatsappBrand" size={20} color="#25D366" />
          <Text style={styles.waText}>{t('Booking updates and support through AppO and WhatsApp.')}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/* ================================================================== 02 Select */

export function TravelSelectScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const t = useT();
  const { width } = useWindowDimensions();
  const it = travelItem(route.params?.id);
  const [opt, setOpt] = useState(it?.options[0]?.id);
  if (!it) return null;
  const def = travelTab(it.tab);
  const chosen = it.options.find(o => o.id === opt) || it.options[0];

  return (
    <View style={styles.safe}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        <View>
          <Image source={it.photo} style={{ width, height: 250 }} resizeMode="cover" resizeMethod="resize" fadeDuration={0} />
          <SafeAreaView edges={['top']} style={styles.photoBar}>
            <BackButton onPhoto />
            <Text style={styles.photoTitle}>{t(def.label)}</Text>
            <View style={{ width: 42 }} />
          </SafeAreaView>
        </View>

        <View style={styles.sheetBody}>
          <View style={styles.rowBetween}>
            <Text style={styles.h1}>{t(def.choose)}</Text>
            <SampleChip />
          </View>
          <View style={styles.placeRow}>
            <Icon name="pin" size={18} color={BLUE} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.placeTitle}>{it.title}</Text>
              <Text style={styles.placeSub}>{it.place}</Text>
            </View>
          </View>

          <Text style={styles.section2}>{t(def.optionsLabel)}</Text>
          <View style={[styles.card, shadow.card]}>
            {it.options.map((o, i) => {
              const on = o.id === chosen.id;
              return (
                <TouchableOpacity key={o.id} style={[styles.optRow, i > 0 && styles.line]} onPress={() => setOpt(o.id)} activeOpacity={0.8}>
                  <Image source={it.photo} style={styles.optThumb} resizeMode="cover" resizeMethod="resize" fadeDuration={0} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.optName}>{o.name}</Text>
                    <Text style={styles.optNote}>{o.note}</Text>
                    <Text style={styles.optPrice}>{usd(o.price)}</Text>
                  </View>
                  <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.card, shadow.card, styles.policy]}>
            <Icon name="doc" size={20} color={BLUE} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.optName}>{t(it.policy.title)}</Text>
              <Text style={styles.optNote}>{t(it.policy.sub)}</Text>
            </View>
          </View>
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.footer}>
        <View style={{ flex: 1 }}>
          <Text style={styles.footLabel}>{t('Total')}</Text>
          <Text style={styles.footTotal}>{usd(chosen.price)}</Text>
        </View>
        <View style={{ flex: 1.3 }}>
          <PrimaryButton title={t('Continue')} onPress={() => navigation.navigate('TravelPay', { id: it.id, option: chosen.id })} />
        </View>
      </SafeAreaView>
    </View>
  );
}

/* ================================================================== 03 Pay */

export function TravelPayScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const t = useT();
  const it = travelItem(route.params?.id);
  const [method, setMethod] = useState<PayMethod>('card');
  if (!it) return null;
  const o = it.options.find(x => x.id === route.params?.option) || it.options[0];

  const methods: { key: PayMethod; title: string; sub: string; art: React.ReactNode }[] = [
    {
      key: 'card',
      title: t('Bank card'),
      sub: 'Visa, UnionPay',
      art: (
        <View style={styles.logos}>
          <Image source={brandLogos.visa} style={styles.logoImg} resizeMode="contain" />
          <Image source={brandLogos.unionClean} style={styles.logoImg} resizeMode="contain" />
        </View>
      ),
    },
    { key: 'appo', title: t('AppO account'), sub: t('Pay with your wallet'), art: <Icon name="walletFill" size={22} color={BLUE} /> },
    { key: 'other', title: t('Other available methods'), sub: t('Additional local options'), art: <Icon name="dotsFill" size={22} color={BLUE} /> },
  ];

  function confirm() {
    const ref = `TRV-${Date.now().toString().slice(-8)}`;
    // nothing is charged: no supplier / payment API exists for travel yet (see the file header)
    navigation.dispatch(StackActions.replace('TravelDone', { id: it!.id, option: o.id, method, ref, at: Date.now() }));
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <BackButton />
        <Text style={styles.barTitle}>{t('Payment')}</Text>
        <View style={{ width: 42 }} />
      </View>
      <ScrollView contentContainerStyle={styles.pad} showsVerticalScrollIndicator={false}>
        <View style={[styles.card, shadow.card, styles.sumRow]}>
          <Image source={it.photo} style={styles.sumThumb} resizeMode="cover" resizeMethod="resize" fadeDuration={0} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.optName} numberOfLines={1}>{it.title}</Text>
            <Text style={styles.optNote} numberOfLines={1}>{o.name} · {it.place}</Text>
          </View>
          <Text style={styles.sumPrice}>{usd(o.price)}</Text>
        </View>

        <Text style={styles.section2}>{t('Choose payment method')}</Text>
        {methods.map(m => {
          const on = m.key === method;
          return (
            <TouchableOpacity key={m.key} style={[styles.method, shadow.card, on && styles.methodOn]} onPress={() => setMethod(m.key)} activeOpacity={0.85}>
              <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
              <View style={styles.methodArt}>{m.art}</View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.optName}>{m.title}</Text>
                <Text style={styles.optNote}>{m.sub}</Text>
              </View>
            </TouchableOpacity>
          );
        })}

        <View style={styles.totalRow}>
          <Text style={styles.footLabel}>{t('Total to pay')}</Text>
          <Text style={styles.footTotal}>{usd(o.price)}</Text>
        </View>
        <PrimaryButton title={t('Confirm payment')} onPress={confirm} />
        <View style={styles.secure}>
          <Icon name="lock" size={14} color="#8A93A8" />
          <Text style={styles.secureText}>{t('Sample booking — no money will be taken.')}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/* ================================================================== 04 Confirm + bill */

export function TravelDoneScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const t = useT();
  const billRef = useRef<any>(null);
  // the bill is the end of the journey: no back arrow (it used to lead back into Select / Pay and confused people), and the
  // phone's back key closes it to AppO Travel, exactly like "Done"
  // popTo, not navigate: in React Navigation 7 `navigate` PUSHES a second Travel on top of the bill instead of going back,
  // so Travel's back arrow then reopened the bill — that was the confusion
  const home = useCallback(() => navigation.popTo('Travel'), [navigation]);
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        home();
        return true;
      });
      return () => sub.remove();
    }, [home]),
  );
  const it = travelItem(route.params?.id);
  if (!it) return null;
  const o = it.options.find(x => x.id === route.params?.option) || it.options[0];
  const def = travelTab(it.tab);
  const method: PayMethod = route.params?.method || 'card';
  const ref: string = route.params?.ref || '—';
  const at = new Date(route.params?.at || Date.now());
  const pad = (n: number) => String(n).padStart(2, '0');
  const when = `${pad(at.getDate())}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][at.getMonth()]}-${at.getFullYear()} ${pad(at.getHours())}:${pad(at.getMinutes())}`;

  const rows: [string, string][] = [
    [t('Booking reference'), ref],
    [t('Date'), when],
    [t('Service'), t(def.label)],
    [t('Booking'), it.title],
    [t('Location'), it.place],
    [t('Option'), `${o.name} · ${o.note}`],
    [t('Cancellation'), t(it.policy.sub)],
    [t('Payment method'), t(METHOD_LABEL[method])],
    [t('Price'), usd(o.price)],
    [t('Taxes & fees'), t('Included')],
  ];
  const text = `AppO Travel (sample) · ${it.title} · ${o.name} · ${usd(o.price)} · Ref ${ref}`;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <View style={{ width: 42 }} />
        <Text style={styles.barTitle}>{t('Booking confirmation')}</Text>
        <View style={{ width: 42 }} />
      </View>
      <ScrollView contentContainerStyle={styles.pad} showsVerticalScrollIndicator={false}>
        {/* the bill — this block is what Share sends as a picture */}
        <View ref={billRef} collapsable={false} style={styles.billWrap}>
          <View style={styles.doneHead}>
            <View style={styles.check}>
              <Icon name="check" size={30} color="#FFFFFF" strokeWidth={3} />
            </View>
            <Text style={styles.doneTitle}>{t('Sample booking complete')}</Text>
            <Text style={styles.doneSub}>
              {t('This is how your booking confirmation will look. No payment was taken — real bookings open when our travel partner is live.')}
            </Text>
          </View>

          <View style={[styles.card, shadow.card, styles.sumRow]}>
            <Image source={it.photo} style={styles.sumThumb} resizeMode="cover" resizeMethod="resize" fadeDuration={0} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.optName} numberOfLines={1}>{it.title}</Text>
              <Text style={styles.optNote} numberOfLines={1}>{it.place}</Text>
            </View>
            <SampleChip />
          </View>

          <View style={[styles.card, shadow.card, styles.bill]}>
            <Text style={styles.billTitle}>{t('Booking details')}</Text>
            {rows.map(([k, v]) => (
              <View key={k} style={styles.billRow}>
                <Text style={styles.billKey}>{k}</Text>
                <Text style={styles.billVal}>{v}</Text>
              </View>
            ))}
            <View style={[styles.billRow, styles.billTotal]}>
              <Text style={styles.billTotalKey}>{t('Total')}</Text>
              <Text style={styles.billTotalVal}>{usd(o.price)}</Text>
            </View>
            <View style={styles.status}>
              <Text style={styles.statusText}>{t('Sample · not charged')}</Text>
            </View>
          </View>
        </View>

        <View style={[styles.card, shadow.card, { paddingVertical: spacing.xs, marginTop: spacing.m }]}>
          {(
            [
              { icon: 'download', label: t('Share bill'), go: () => shareReceiptImage(billRef, text, 'AppO Travel') },
              { icon: 'bellFill', label: t('Service updates'), go: () => navigation.navigate('Notifications') },
              { icon: 'whatsappBrand', label: t('Updates via WhatsApp'), go: () => openAppoWhatsApp(`Hi AppO, about my travel booking ${ref}`) },
            ] as const
          ).map((r, i) => (
            <TouchableOpacity key={r.label} style={[styles.linkRow, i > 0 && styles.line]} onPress={r.go} activeOpacity={0.7}>
              <Icon name={r.icon} size={20} color={r.icon === 'whatsappBrand' ? '#25D366' : BLUE} />
              <Text style={styles.linkText}>{r.label}</Text>
              <Icon name="chevron" size={16} color={colors.textTertiary} strokeWidth={2.2} />
            </TouchableOpacity>
          ))}
        </View>

        <View style={{ marginTop: spacing.xl }}>
          <PrimaryButton title={t('Done')} onPress={home} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/* ================================================================== styles */

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  bar: { height: 62, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.base },
  barTitle: { fontSize: 18, fontWeight: '800', color: NAVY },
  body: { paddingBottom: spacing.giant },
  pad: { paddingHorizontal: spacing.base, paddingBottom: spacing.giant },
  abs: { position: 'absolute', top: 0, left: 0 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E3E7EF' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.s },

  sample: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radii.full, backgroundColor: '#EEF1F6' },
  sampleLight: { backgroundColor: 'rgba(255,255,255,0.25)' },
  sampleText: { fontSize: 10.5, fontWeight: '800', color: '#6B7690' },


  hero: { height: 170, borderRadius: radii.xxl, overflow: 'hidden', marginHorizontal: spacing.base, backgroundColor: '#DCE6F7' },
  heroText: { position: 'absolute', left: spacing.base, right: 64, bottom: spacing.base },
  heroIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginBottom: spacing.s },
  heroSub: { color: 'rgba(255,255,255,0.9)', fontSize: 12.5, marginTop: 3 },
  heroTitle: { color: '#FFFFFF', fontSize: 21, fontWeight: '800', letterSpacing: -0.3 },
  heroGo: { position: 'absolute', right: spacing.base, bottom: spacing.base, width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },


  section: { fontSize: 16, fontWeight: '800', color: NAVY, marginTop: spacing.xl, marginBottom: spacing.s, marginHorizontal: spacing.base },
  section2: { fontSize: 15, fontWeight: '800', color: NAVY, marginTop: spacing.xl, marginBottom: spacing.s },
  itemCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.ms, marginHorizontal: spacing.base, marginBottom: spacing.ms },
  itemPhoto: { width: 76, height: 76, borderRadius: radii.lg },
  itemTitle: { fontSize: 14.5, fontWeight: '800', color: NAVY },
  itemPlace: { fontSize: 12, color: '#6B7690', marginTop: 2 },
  itemFoot: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: 6 },
  itemPrice: { fontSize: 13, fontWeight: '800', color: BLUE },

  waBand: { flexDirection: 'row', alignItems: 'center', gap: spacing.ms, backgroundColor: '#E9F1FF', borderRadius: radii.xl, padding: spacing.m, marginHorizontal: spacing.base, marginTop: spacing.xl },
  waText: { flex: 1, fontSize: 12.5, fontWeight: '700', color: NAVY },

  photoBar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.base, paddingTop: spacing.s },
  photoTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
  sheetBody: { backgroundColor: BG, marginTop: -22, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, paddingHorizontal: spacing.base, paddingTop: spacing.xl },
  h1: { fontSize: 20, fontWeight: '800', color: NAVY, letterSpacing: -0.3 },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.ms, marginTop: spacing.m },
  placeTitle: { fontSize: 15, fontWeight: '800', color: NAVY },
  placeSub: { fontSize: 12.5, color: '#6B7690', marginTop: 1 },

  card: { backgroundColor: colors.surface, borderRadius: radii.xl, paddingHorizontal: spacing.base },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m },
  optThumb: { width: 58, height: 58, borderRadius: radii.md },
  optName: { fontSize: 14, fontWeight: '800', color: NAVY },
  optNote: { fontSize: 12, color: '#6B7690', marginTop: 2 },
  optPrice: { fontSize: 13.5, fontWeight: '800', color: BLUE, marginTop: 4 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#C5CEDD', alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: BLUE },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: BLUE },
  policy: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.base, marginTop: spacing.m },

  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, paddingHorizontal: spacing.base, paddingTop: spacing.m, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E3E7EF' },
  footLabel: { fontSize: 12, color: '#6B7690', fontWeight: '600' },
  footTotal: { fontSize: 19, fontWeight: '800', color: NAVY },

  sumRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.m, marginTop: spacing.xs },
  sumThumb: { width: 56, height: 56, borderRadius: radii.md },
  sumPrice: { fontSize: 14, fontWeight: '800', color: NAVY },
  method: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.base, marginBottom: spacing.ms, borderWidth: 1.5, borderColor: 'transparent' },
  methodOn: { borderColor: BLUE },
  methodArt: { width: 58, height: 40, borderRadius: radii.md, backgroundColor: '#F1F5FD', alignItems: 'center', justifyContent: 'center' },
  logos: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  logoImg: { width: 25, height: 18 },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.m, marginBottom: spacing.base },
  secure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: spacing.m },
  secureText: { fontSize: 12, color: '#8A93A8' },

  billWrap: { backgroundColor: BG, paddingBottom: spacing.xs },
  doneHead: { alignItems: 'center', paddingTop: spacing.s, paddingBottom: spacing.base },
  check: { width: 64, height: 64, borderRadius: 32, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center', borderWidth: 6, borderColor: '#D9E6FF' },
  doneTitle: { fontSize: 20, fontWeight: '800', color: NAVY, marginTop: spacing.m },
  doneSub: { fontSize: 12.5, color: '#6B7690', textAlign: 'center', marginTop: 6, marginHorizontal: spacing.base, lineHeight: 18 },
  bill: { paddingVertical: spacing.base, marginTop: spacing.m },
  billTitle: { fontSize: 15, fontWeight: '800', color: NAVY, marginBottom: spacing.s },
  billRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.m, paddingVertical: 7 },
  billKey: { fontSize: 12.5, color: '#6B7690' },
  billVal: { flex: 1, fontSize: 12.5, fontWeight: '700', color: NAVY, textAlign: 'right' },
  billTotal: { borderTopWidth: 1, borderTopColor: '#E3E7EF', borderStyle: 'dashed', marginTop: spacing.s, paddingTop: spacing.m },
  billTotalKey: { fontSize: 15, fontWeight: '800', color: NAVY },
  billTotalVal: { fontSize: 17, fontWeight: '800', color: BLUE },
  status: { alignSelf: 'center', marginTop: spacing.m, paddingHorizontal: spacing.m, paddingVertical: 5, borderRadius: radii.full, backgroundColor: '#FFF3D6' },
  statusText: { fontSize: 11.5, fontWeight: '800', color: '#B07600' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingVertical: spacing.ml },
  linkText: { flex: 1, fontSize: 14, fontWeight: '700', color: NAVY },
});
