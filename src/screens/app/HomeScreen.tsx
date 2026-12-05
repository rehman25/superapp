// screens/app/HomeScreen.tsx — Home, built 1:1 to the client's "Customer Super App" reference:
// blue header (logo · search · bell) → white profile card (photo, greeting, loyalty tier) →
// Wallet Balance card with "+ Add Money" and Send · Scan & Pay · Pay Bills · Transfer · More →
// Bank Account banner ("New" · Open Account) → AppO Card strip (AppO Pay | UnionPay | VISA) → the 10
// service tiles (solid colour glyphs) → "Explore the World" photo banner with the "Up to 50% OFF"
// badge → Featured in Marketplace product cards → then the portal Dashboard's Quick Actions and
// Recent Activity. Content = the customer portal session: /me, /accounts, /cards, /visa-issuing,
// /transactions, /marketing/loyalty/user.
//
// Responsive: rows are built from the window width (useWindowDimensions); the grids pick their
// column count from it and tiles use percentages.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon, { IconName } from '../../components/Icon';
import Avatar from '../../components/Avatar';
import GradientBg from '../../components/GradientBg';
import { EmptyState, PressableScale, SectionHeader, shadow, SkeletonRows } from '../../components/ui';
import { TxnRow } from './TransactionsScreen';
import { HomeDiscovery, HomeFeedPreview } from './HomeSections';
import StatementReceipt from '../../components/StatementReceipt';
import { colors, radii, spacing } from '../../theme';
import { images } from '../../assets';
import { brandLogos } from '../../assets/home';
import { SERVICES } from '../../data/services';
import { marketplace, MpProduct, price, productImage } from '../../services/marketplace';
import { useAppDispatch, useAppSelector } from '../../store';
import { balanceSummary, loadSession, money as fmt } from '../../store/sessionSlice';
import { cardLast4 } from '../../services/portalApi';
import { loadSemProfile } from '../../store/authSlice';
import { homeCard as pickHomeCard, isDefaultCard, isInactive, walletCurrency } from '../../services/superapp';
import { miniStatement, MiniTxn } from '../../services/cards';
import WalletCard from '../../components/WalletCard';
import CardUnmaskSheet from '../../components/CardUnmaskSheet';
import TransactionPinSheet from '../../components/TransactionPinSheet';
import type { AppStackParamList } from '../../navigation/types';
import { showAlert, showToast } from '../../components/AppModal';
import LocaleSheet from '../../components/LocaleSheet';
import { Flag } from '../../components/CountryPicker';
import { useLang, useT } from '../../i18n';
import { loadCountry, useCountry } from '../../i18n/country';
import { setCountry as setSocialCountry } from '../../store/discoverSlice';
import { operatingCountry } from '../../services/catalog';
import type { TravelTab } from './TravelScreen';
import { gamification, GamiProfile, TIERS } from '../../services/gamification';

type Nav = NativeStackNavigationProp<AppStackParamList>;

/** kept for the older screens that still import it */
export function money(v?: string | number, currency?: string): string {
  return fmt(v, currency);
}

const BLUE = '#1E6BFF';
const NAVY = '#0A1E5A';

// the wallet card's action row (client's order): AppO Social, Send, Invoices, My QR, More.
// Nothing here repeats another Home item — Scan & Pay is the centre tab, Transfer and Bill Pay
// are Quick Actions, and Cash Out lives on the Pay tab.
const WALLET_ACTIONS: { key: string; label: string; icon: IconName; bg: string; fg: string; art?: number }[] = [
  { key: 'social', label: 'AppO Social', icon: 'userFill', bg: '#E3EEFF', fg: BLUE, art: images.appoEmblem },
  { key: 'send', label: 'Send', icon: 'sendFill', bg: BLUE, fg: '#FFFFFF' },
  { key: 'invoices', label: 'Invoices', icon: 'receiptFill', bg: '#ECE8FF', fg: '#6E4BFF' },
  { key: 'myqr', label: 'My QR', icon: 'myQrFill', bg: '#E3EEFF', fg: BLUE },
  { key: 'more', label: 'More', icon: 'dotsFill', bg: '#E3EEFF', fg: BLUE },
];

// the Home services grid (user 2026-10-20): Flights, Hotels, eSIM, Remittance, Insurance, Games,
// Airport Lounges, Loyalty, Marketplace + Taxi & Ride in the 10th slot. Flights / Hotels / eSIM are the Boxo
// mini apps of the design guide (§9); Remittance, Games and Lounges have no backend yet: those say
// "coming soon" instead of opening an empty screen. The other four open screens that already exist.
// Home services grid = the travel supplier's customer-facing APIs (user 2026-11-01, list "Hotel API, Car API, Package API,
// Flight API, Cruise API, Insurance API, Transfer API, Ticket API, Visa API"). Hotel Inventory / Hotel PUSH / Payment
// Process are back-office APIs, not tiles. Every tile opens AppO Travel (TravelScreen) on its tab — Discover + search only until the supplier is wired.
const HOME_SERVICES: { key: TravelTab; label: string; icon: IconName; bg: string; fg: string }[] = [
  { key: 'flights', label: 'Flights', icon: 'planeFill', bg: '#E4EEFF', fg: '#2E7CF6' },
  { key: 'hotels', label: 'Hotels', icon: 'hotelFill', bg: '#FFEEDD', fg: '#FF7A00' },
  { key: 'cars', label: 'Car Rental', icon: 'carFill', bg: '#DDF6F4', fg: '#0EA5A0' },
  { key: 'packages', label: 'Tour Packages', icon: 'suitcaseFill', bg: '#E2F7E9', fg: '#1FAE55' },
  { key: 'cruises', label: 'Cruises', icon: 'shipFill', bg: '#E4EEFF', fg: '#2E7CF6' },
  { key: 'insurance', label: 'Insurance', icon: 'shieldFill', bg: '#EEE6FF', fg: '#7B4DFF' },
  { key: 'transfers', label: 'Transfers', icon: 'shuttleFill', bg: '#FFE3F0', fg: '#FF3B8D' },
  { key: 'tickets', label: 'Tickets', icon: 'ticketFill', bg: '#FFF3D6', fg: '#F5A300' },
  { key: 'visa', label: 'Visa', icon: 'passportFill', bg: '#FFE4E2', fg: '#F03B2E' },
];


const FEAT_GAP = 8;

// Home shows four quick actions in the solid-icon style of the wallet card / services grid;
// "See All" opens the Pay tab, which lists every portal action
const HOME_QUICK: { key: string; label: string; sub: string; icon: IconName; bg: string; fg: string }[] = [
  { key: 'whatsapp', label: 'Bill Pay', sub: 'WhatsApp', icon: 'billFill', bg: '#E2F7E9', fg: '#1FAE55' },
  { key: 'loyalty', label: 'Loyalty', sub: 'Rewards', icon: 'starFill', bg: '#FFF3D6', fg: '#F5A300' },
  { key: 'visa', label: 'Visa Direct', sub: 'Card to card', icon: 'cardFill', bg: '#E4EEFF', fg: '#2E7CF6' },
  { key: 'transfer', label: 'Transfer', sub: 'Send Money', icon: 'transferFill', bg: '#EEE6FF', fg: '#7B4DFF' },
];

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning!' : h < 18 ? 'Good afternoon!' : 'Good evening!';
}

export default function HomeScreen() {
  const navigation = useNavigation<Nav>();
  const dispatch = useAppDispatch();
  const { width } = useWindowDimensions();
  const { user, accounts, cards, visaCards, transactions, loyalty, loading } = useAppSelector(s => s.session);
  const semOnly = useAppSelector(s => s.auth.semOnly);
  const baasLinked = useAppSelector(s => s.auth.baasLinked);
  const t = useT();
  const [gami, setGami] = useState<GamiProfile | null>(null);
  useEffect(() => {
    if (!user?.id) return setGami(null);
    let live = true;
    gamification.profile(user.id).then(p => live && setGami(p && typeof p === 'object' ? p : null)).catch(() => live && setGami(null));
    return () => {
      live = false;
    };
  }, [user?.id]);
  const lang = useLang();
  // top-right chip: the country the phone is in (mobile network, else the number's dial code) + the language
  const country = useCountry();
  const phoneCc = useAppSelector(s => s.auth.phoneCc);
  const [localeOpen, setLocaleOpen] = useState(false);
  useEffect(() => {
    loadCountry(phoneCc);
  }, [phoneCc]);
  // Signed in with Mobile PIN (Samilgo): balance + cards come from mobile_app_cust_enq, not BaaS
  const semProfile = useAppSelector(s => s.auth.profile);
  const semEnqError = useAppSelector(s => s.auth.semEnqError);
  // Home's card, the old app's rule (HomeLandingActivity1.observeData): the server's default among the
  // allowed BINs, else the first of them — `zeroIndex` says the fallback was used, and Activate then
  // also makes that card the default, like the old app does
  const picked = useMemo(() => (semOnly ? pickHomeCard(semProfile) : { card: null, zeroIndex: false }), [semOnly, semProfile]);
  const homeCard = picked.card;
  const homeInactive = !!homeCard && isInactive(homeCard);
  // the old tile tap = "View Card Details" (PIN-gated unmask); Activate = set the transaction PIN
  const [unmaskOpen, setUnmaskOpen] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  // Recent for a Samilgo session = the card's last transactions (mapp_card_ministmt), like the old Home
  const [recentSem, setRecentSem] = useState<MiniTxn[] | null>(null);
  // old Home: tapping a Recent row opens its receipt (PaymentReceiptDialog)
  const [receiptTxn, setReceiptTxn] = useState<MiniTxn | null>(null);
  const inactiveAsked = useRef<string | null>(null);
  const [featured, setFeatured] = useState<MpProduct[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [hidden, setHidden] = useState(false);

  // Signed in on the switch: the wallet + card come from mobile_app_cust_enq. Offers, Social and the
  // other BaaS sections have no session in this mode — say that once, and say it if the enquiry failed.
  // With ENV.BAAS_BRIDGE the same sign-in also tries BaaS (login-sync): say plainly whether the bank side came up and,
  // when it did not, the server's own reason — so a tester can tell "wrong BaaS PIN" from "no BaaS user" from a timeout.
  const baasError = useAppSelector(s => s.auth.baasError);
  useEffect(() => {
    if (!semOnly) return;
    if (semEnqError) return showToast(`Your cards could not be loaded (${semEnqError}). Pull down to try again.`);
    if (baasLinked) return;
    if (baasError && !/still answering/i.test(baasError)) return showToast(`Bank, loyalty and rewards are not connected: ${baasError}`);
    if (!baasError) showToast('Signed in with Mobile PIN — offers and AppO Social are not available in this mode yet.');
  }, [semOnly, semEnqError, baasLinked, baasError]);

  // The old Home's "Card Inactive" dialog (not cancelable): only when the card is the server's default
  // (default_card_status "1" + same card_ref_num) and Inactive — "Activate Card" opens the PIN setup.
  useEffect(() => {
    if (!semOnly || !homeCard || !semProfile) return;
    const apiDefault = String(semProfile.default_card_data?.default_card_status || '') === '1' && isDefaultCard(semProfile, homeCard);
    if (apiDefault && homeInactive && inactiveAsked.current !== homeCard.card_ref_num) {
      inactiveAsked.current = homeCard.card_ref_num;
      showAlert('Card Inactive', 'Your card is inactive. Please activate your card to continue using Appopay services.', [
        { text: 'Activate Card', onPress: () => setPinOpen(true) },
      ]);
    }
  }, [semOnly, semProfile, homeCard, homeInactive]);

  // the last 10 transactions of Home's card — skipped for an inactive one, as the old Home skips it
  useEffect(() => {
    if (!semOnly || !homeCard || !semProfile || homeInactive) {
      setRecentSem(null);
      return;
    }
    let on = true;
    miniStatement(semProfile, homeCard)
      .then(list => on && setRecentSem(list.slice(0, 10)))
      .catch(() => on && setRecentSem([]));
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [semOnly, semProfile, homeCard?.card_ref_num, homeInactive, refreshKey]);

  // Featured strip: real products from the marketplace, or the strip is not rendered at all.
  useEffect(() => {
    let on = true;
    marketplace
      .products()
      .then(list => {
        if (!on) return;
        const feat = list.filter(pr => pr.is_featured);
        setFeatured((feat.length ? feat : list).slice(0, 8));
      })
      .catch(() => on && setFeatured([]));
    return () => {
      on = false;
    };
  }, []);

  // responsive metrics
  const gutter = spacing.base;
  const contentW = width - gutter * 2;
  const serviceCols = width < 360 ? 4 : 5;
  const quickCols = width < 360 ? 3 : 4;
  const bannerW = contentW;
  const bannerH = Math.round(Math.min(112, bannerW * 0.32));
  const compact = width < 380;
  // four product cards fill the row, like the reference (a wider screen just gets bigger cards)
  const featW = Math.floor((contentW - FEAT_GAP * 3) / 4);

  // Moe 2026-10-05: the top figure is the BANK ACCOUNT balance when the customer has one — never the card
  // wallets (those are on the card tile below). A Samilgo-only session has no BaaS accounts, so it reads
  // $ 0.00 until the two sessions are bridged; the card's own balance stays on the tile.
  const summary = useMemo(() => balanceSummary(accounts), [accounts]);
  // the mini statement's currency = the card's wallet currency ("840" → USD)
  const semCurrency = walletCurrency(homeCard?.wallet_info) || 'USD';
  const recent = transactions.slice(0, 5);
  const latestVisa = visaCards[0];
  const latestCard = cards[0];
  const unread = transactions.filter(t => Date.now() - new Date(t.created_at || 0).getTime() < 7 * 864e5).length;

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setRefreshKey(k => k + 1);
    // a Samilgo session refreshes its cards + balance with mobile_app_cust_enq, like the old app's
    // updateBalance(); a BaaS session reloads /me, /accounts, /cards …
    if (semOnly) await dispatch(loadSemProfile());
    // the BaaS side too when this Mobile PIN session also holds a BaaS token (bank balance, loyalty badge)
    if (!semOnly || baasLinked) await dispatch(loadSession());
    setRefreshing(false);
  }, [dispatch, semOnly, baasLinked]);


  function go(key: string) {
    switch (key) {
      case 'send':
      case 'transfer':
        navigation.navigate('SendMoney');
        break;
      case 'qr':
        navigation.navigate('ScanQr');
        break;
      case 'myqr':
        navigation.navigate('PayCode');
        break;
      case 'bills':
      case 'invoices':
        navigation.navigate('Invoices');
        break;
      case 'visa':
        navigation.navigate('VisaDirect');
        break;
      case 'whatsapp':
        navigation.navigate('WhatsAppBanking');
        break;
      case 'more':
        navigation.navigate('Tabs', { screen: 'Pay' });
        break;
      case 'cashin':
        navigation.navigate('Cash', { kind: 'cash-in' });
        break;
      case 'cashout':
        navigation.navigate('Cash', { kind: 'cash-out' });
        break;
      case 'open':
        navigation.navigate('OpenAccount');
        break;
      case 'qrhistory':
        navigation.navigate('Transactions', { qr: true });
        break;
      case 'cashback':
        navigation.navigate('Cashback');
        break;
      case 'discount':
        navigation.navigate('Discounts');
        break;
      case 'coupons':
        navigation.navigate('Coupons');
        break;
      case 'offers':
        navigation.navigate('Offers');
        break;
      case 'loyalty':
        navigation.navigate('Loyalty');
        break;
      case 'rewards':
        navigation.navigate('Tabs', { screen: 'VAS' });
        break;
      case 'market':
        navigation.navigate('Marketplace');
        break;
      case 'social':
        navigation.navigate('Social');
        break;
      case 'lifestyle':
        navigation.navigate('Tabs', { screen: 'Lifestyle' });
        break;
      default: {
        const svc = SERVICES.find(s => s.key === key);
        if (svc) navigation.navigate('MarketCategory', { category: svc.key });
        else showAlert(key, 'Coming soon.');
      }
    }
  }

  /** the card strip's network logos: that network's newest card, else Get a Card on it */
  function openCardOf(network: 'unionpay' | 'visa') {
    // user 2026-10-05: the UnionPay logo (like the AppO robot) always opens Get a Card with that card shown;
    // the strip's body / chevron is what opens an existing card or My Cards
    if (network === 'unionpay') return navigation.navigate('GetCard', { network: 'unionpay' });
    if (network === 'visa') {
      if (latestVisa) navigation.navigate('CardDetail', { kind: 'visa', id: latestVisa.id });
      else navigation.navigate('GetCard', { network: 'visa' });
    }
  }

  /** the robot beside the network logos: the customer's card as the AppO card */
  function openAppoCard() {
    // Samilgo session: the AppO Pay robot lists the customer's AppoPay cards in My Cards
    // user 2026-10-05: always Get a Card, with the AppO card shown (AppO emblem on the preview)
    navigation.navigate('GetCard', { network: 'appo' });
  }

  function openLatestCard() {
    // a Samilgo card has no BaaS id for CardDetail — My Cards lists it from the enquiry instead
    if (semOnly) return navigation.navigate('Cards');
    if (latestVisa) navigation.navigate('CardDetail', { kind: 'visa', id: latestVisa.id });
    else if (latestCard) navigation.navigate('CardDetail', { kind: 'unionpay', id: latestCard.id });
    else navigation.navigate('GetCard');
  }

  function openService(key: TravelTab) {
    navigation.navigate('Travel', { tab: key });
  }

  const firstName = (user?.full_name || semProfile?.cust_name || '').trim().split(/\s+/)[0];
  const amt = (v: number, c: string) => (hidden ? '••••••' : fmt(v, c));
  // top-right chip = the customer's badge (AppO Rewards), user 2026-11-01: "wahan badge ana chaiye". The best
  // tier the server lists in /gamification/profile; no profile or no badge yet → a grey medal, "Start earning".
  const badgeTier = bestTier(gami);
  const badgeLabel = badgeTier ? t('{tier} Badge', { tier: t(badgeTier.label) }) : t('My Badge');
  // second line = the customer's loyalty points (user 2026-11-07: "yahan loyalty point any chaiye") — the same
  // /marketing/loyalty/user/{id} figure Daily AppO shows, 0 until the server has a balance
  const badgeSub = t('{n} pts', { n: (loyalty?.points_balance ?? 0).toLocaleString() });
  const last4 = semOnly
    ? (homeCard?.mask_card_num || '').replace(/\D/g, '').slice(-4) || null
    : latestVisa
    ? latestVisa.last4 || '••••'
    : latestCard
    ? cardLast4(latestCard)
    : null;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing || loading} onRefresh={refresh} tintColor={colors.onPrimary} />}>
        {/* blue sky header behind the top bar and the profile card */}
        <View style={styles.headerBg} pointerEvents="none">
          <GradientBg colors={['#2A78FF', '#6FB0FF']} style={styles.headerGrad} />
          <View style={styles.headerGlow1} />
          <View style={styles.headerGlow2} />
        </View>

        {/* SEM (MPIN) sign-in has no BaaS session, so every data section below is empty — say so */}
        {/* top bar: logo · search · bell */}
        <View style={[styles.topBar, { paddingHorizontal: gutter }]}>
          <Image source={images.logoWhite} style={[styles.logo, compact && styles.logoCompact]} resizeMode="contain" />
          <TouchableOpacity style={styles.search} activeOpacity={0.85} onPress={() => go('market')}>
            <Icon name="search" size={17} color={BLUE} strokeWidth={2} />
            <Text style={styles.searchText} numberOfLines={1}>
              {width < 400 ? t('Search…') : t('Search products, services…')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.locale}
            onPress={() => setLocaleOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`${country.name}, ${lang === 'es' ? 'Español' : 'English'}`}>
            <Flag country={country} size={22} />
            <Text style={styles.localeText}>{lang.toUpperCase()}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.bell} onPress={() => navigation.navigate('Notifications')}>
            <Icon name="bellFill" size={24} color={colors.onPrimary} />
            {unread > 0 ? <View style={styles.badge} /> : null}
          </TouchableOpacity>
        </View>

        <LocaleSheet
          visible={localeOpen}
          onClose={() => setLocaleOpen(false)}
          withCountry
          phoneCc={phoneCc}
          // AppO Social lists merchants per country — follow the pick when AppO operates there
          onCountry={c => {
            if (operatingCountry(c.code)) dispatch(setSocialCountry(c.code));
          }}
        />

        {/* profile card: photo · greeting · badge (AppO Rewards) */}
        <View style={[styles.profileRow, { marginHorizontal: gutter }]}>
          <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate('Tabs', { screen: 'Profile' })}>
            <Avatar name={user?.full_name || user?.email} size={compact ? 42 : 46} ring="rgba(255,255,255,0.85)" />
          </TouchableOpacity>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.hello, compact && { fontSize: 15 }]} numberOfLines={1}>
              {firstName ? t('Hello, {name} 👋', { name: firstName }) : t('Welcome back! 👋')}
            </Text>
            <Text style={styles.greet}>{t(greeting())}</Text>
          </View>
          <PressableScale style={styles.tier} onPress={() => go('loyalty')}>
            <View style={[styles.tierIcon, { backgroundColor: badgeTier ? badgeTier.color : 'rgba(255,255,255,0.18)' }]}>
              <Icon name="crown" size={13} color={badgeTier && badgeTier.key !== 'silver' && badgeTier.key !== 'platinum' ? '#FFFFFF' : badgeTier ? '#4B5563' : '#F4B400'} strokeWidth={2} />
            </View>
            <View style={styles.tierText}>
              <Text style={styles.tierLabel} numberOfLines={1}>{badgeLabel}</Text>
              <Text style={styles.tierPts} numberOfLines={1}>{badgeSub}</Text>
            </View>
            <Icon name="chevron" size={14} color={colors.onPrimary} />
          </PressableScale>
        </View>

        <View style={{ paddingHorizontal: gutter }}>
          {/* wallet balance card + its five actions */}
          <View style={[styles.wallet, shadow.card]}>
            <View style={styles.walletHead}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.walletLabelRow}>
                  <Text style={styles.walletLabel}>{t('Wallet Balance')}</Text>
                  <TouchableOpacity onPress={() => setHidden(h => !h)} hitSlop={8}>
                    <Icon name={hidden ? 'eyeOff' : 'eye'} size={15} color={NAVY} strokeWidth={1.8} />
                  </TouchableOpacity>
                </View>
                <Text style={[styles.walletValue, compact && { fontSize: 22 }]} numberOfLines={1} adjustsFontSizeToFit>
                  {amt(summary.total, summary.currency)}
                </Text>
              </View>
              <PressableScale style={styles.addMoney} onPress={() => go('cashin')}>
                <Icon name="plusBold" size={13} color={BLUE} />
                <Text style={styles.addMoneyText}>{t('Add Money')}</Text>
              </PressableScale>
            </View>
            <View style={styles.walletActions}>
              {WALLET_ACTIONS.map(a => (
                <PressableScale key={a.key} style={styles.walletAction} onPress={() => go(a.key)}>
                  <View style={[styles.walletActionIcon, { backgroundColor: a.bg }, a.key === 'send' && styles.walletActionSend]}>
                    {a.art ? <Image source={a.art} style={styles.walletActionArt} resizeMode="contain" /> : <Icon name={a.icon} size={24} color={a.fg} />}
                  </View>
                  <Text style={styles.walletActionLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t(a.label)}</Text>
                </PressableScale>
              ))}
            </View>
          </View>

          {/* the customer's default Samilgo card as a UnionPay Wallet tile (Mobile PIN sign-in only);
              the chevron opens My Cards, which lists the rest */}
          {/* always shown (user 2026-10-05: "balance naw ho ya card naw ho tu design tu dikhao") — with no
              card it is the same tile with an empty number and $ 0.00 */}
          {/* old Home: tapping the tile opens "View Card Details" (PIN-gated); an Inactive card is dimmed,
              not tappable, and gets the "Activate" pill (→ Setup Transaction Pin) */}
          <View>
            <WalletCard
              card={homeCard}
              isDefault={!!homeCard && isDefaultCard(semProfile, homeCard)}
              dimmed={homeInactive}
              onPress={!homeCard ? () => navigation.navigate('Cards') : homeInactive ? undefined : () => setUnmaskOpen(true)}
              // old Home: the Pre-Auth balance opens the card's pre-auth transactions (PreAuthActivity)
              onPreAuth={homeCard ? () => navigation.navigate('PreAuth', { cardRef: homeCard.card_ref_num }) : undefined}
            />
            {homeInactive ? (
              <TouchableOpacity style={styles.activate} onPress={() => setPinOpen(true)} activeOpacity={0.8} accessibilityRole="button">
                <Text style={styles.activateText}>Activate</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* bank account banner */}
          <PressableScale style={[styles.bank, shadow.card]} onPress={() => go('open')}>
            <View style={styles.bankIcon}>
              <Icon name="bankFill" size={22} color={colors.onPrimary} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={styles.bankTitleRow}>
                <Text style={styles.bankTitle}>Bank Account</Text>
                <View style={styles.newPill}>
                  <Text style={styles.newPillText}>New</Text>
                </View>
              </View>
              <Text style={styles.bankSub} numberOfLines={2}>Open your AppO Bank Account</Text>
              <Text style={styles.bankHint} numberOfLines={2}>Save, receive salary, and grow your money.</Text>
            </View>
            <View style={styles.bankCta}>
              <Text style={styles.bankCtaText}>Account</Text>
              <Icon name="chevron" size={12} color={colors.onPrimary} strokeWidth={2.4} />
            </View>
          </PressableScale>

          {/* AppO Card strip — body opens the newest card; the AppO Pay robot sits beside the network
              logos (opens the AppO card), each network logo opens that network's card */}
          <View style={[styles.cardStrip, shadow.card]}>
            <TouchableOpacity style={styles.cardStripBody} activeOpacity={0.8} onPress={openLatestCard}>
              <Image source={images.logoWhite} style={styles.cardStripLogo} resizeMode="contain" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.cardStripTitle}>{last4 ? 'AppO Card' : 'Get your AppO Card'}</Text>
                <Text style={styles.cardStripNum} numberOfLines={1}>
                  {last4 ? `•••• •••• ${last4}` : 'Virtual UnionPay or Visa · instant'}
                </Text>
              </View>
            </TouchableOpacity>
            <View style={styles.cardStripBrands}>
              <TouchableOpacity onPress={openAppoCard} hitSlop={10} activeOpacity={0.6}>
                <View style={styles.cardStripBadge}>
                  <Image source={images.appoEmblem} style={styles.cardStripEmblem} resizeMode="contain" />
                </View>
              </TouchableOpacity>
              <View style={styles.cardStripDivider} />
              <TouchableOpacity onPress={() => openCardOf('unionpay')} hitSlop={10} activeOpacity={0.6}>
                <Image source={brandLogos.unionClean} style={styles.cardStripUnion} resizeMode="contain" />
              </TouchableOpacity>
              <View style={styles.cardStripDivider} />
              <TouchableOpacity onPress={() => openCardOf('visa')} hitSlop={10} activeOpacity={0.6}>
                <Image source={brandLogos.visaWhite} style={styles.cardStripVisa} resizeMode="contain" />
              </TouchableOpacity>
            </View>
            <TouchableOpacity onPress={openLatestCard} hitSlop={8}>
              <Icon name="chevron" size={15} color={colors.onPrimary} strokeWidth={2.2} />
            </TouchableOpacity>
          </View>

          {/* Daily AppO + Offers / Stores Near You (blueprint: a daily reason to open AppO) */}
          <HomeDiscovery refreshKey={refreshKey} />

          {/* services grid (Flights … Marketplace) */}
          <View style={[styles.services, shadow.card]}>
            {HOME_SERVICES.map(s => {
              const look = s;
              return (
                <PressableScale key={s.key} style={{ width: `${100 / serviceCols}%`, alignItems: 'center', paddingVertical: spacing.sm }} onPress={() => openService(s.key)}>
                  <View style={[styles.serviceIcon, { backgroundColor: look.bg }]}>
                    <Icon name={look.icon} size={27} color={look.fg} />
                  </View>
                  <Text style={styles.serviceLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t(s.label)}</Text>
                </PressableScale>
              );
            })}
          </View>

          {/* what the merchants you follow posted */}
          <HomeFeedPreview />


          {/* Featured in Marketplace — live products only (GET /marketplace/products); the section
              is hidden when the catalogue has none, never filled with samples. */}
          {featured.length > 0 ? (
            <>
              <View style={styles.featHead}>
                <Text style={styles.featTitle}>Featured in Marketplace</Text>
                <TouchableOpacity style={styles.seeAll} onPress={() => go('market')} hitSlop={8}>
                  <Text style={styles.seeAllText}>See All</Text>
                  <Icon name="chevron" size={14} color={BLUE} strokeWidth={2.4} />
                </TouchableOpacity>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.featRow}>
                {featured.map(pr => (
                  <PressableScale
                    key={pr.id}
                    style={[styles.feat, shadow.card, { width: featW }]}
                    onPress={() => navigation.navigate('Product', { productId: pr.id, merchantId: pr.merchant_id })}>
                    <Image source={productImage(pr)} style={[styles.featImg, { width: featW - 10, height: featW - 10 }]} resizeMode="cover" />
                    <Text style={styles.featName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{pr.name}</Text>
                    <View style={styles.featPriceRow}>
                      <Text style={styles.featPrice} numberOfLines={1}>{price(pr.price, pr.currency)}</Text>
                      <Icon name="cartFill" size={12} color={BLUE} />
                    </View>
                  </PressableScale>
                ))}
              </ScrollView>
            </>
          ) : null}

          {/* portal dashboard quick actions */}
          <SectionHeader title={t('Quick Actions')} action={t('See All')} onAction={() => go('more')} style={{ marginTop: spacing.xl }} />
          <View style={styles.quickGrid}>
            {HOME_QUICK.map(q => (
              <PressableScale
                key={q.key}
                style={[styles.quickTile, shadow.card, { width: `${100 / quickCols - 2.2}%` }]}
                onPress={() => go(q.key)}>
                <View style={[styles.quickIcon, { backgroundColor: q.bg }]}>
                  <Icon name={q.icon} size={22} color={q.fg} />
                </View>
                <Text style={styles.quickLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{t(q.label)}</Text>
                <Text style={styles.quickSub} numberOfLines={1}>{t(q.sub)}</Text>
              </PressableScale>
            ))}
            {Array.from({ length: (quickCols - (HOME_QUICK.length % quickCols)) % quickCols }).map((_, i) => (
              <View key={`qs${i}`} style={{ width: `${100 / quickCols - 2.2}%` }} />
            ))}
          </View>

          {/* recent activity — a Samilgo session shows the card's mini statement (old Home's "Recent") */}
          <SectionHeader title={t('Recent Activity')} action={semOnly ? undefined : t('View All')} onAction={() => navigation.navigate('Transactions')} />
          {semOnly ? (
            !homeCard || homeInactive ? (
              <EmptyState icon="statement" title="No transactions yet" sub={homeInactive ? 'Activate your card to see its transactions.' : 'Your card payments will show up here.'} />
            ) : recentSem === null ? (
              <SkeletonRows rows={3} />
            ) : recentSem.length === 0 ? (
              <EmptyState icon="statement" title="No transactions yet" sub="Your card payments will show up here." />
            ) : (
              recentSem.map((t, i) => <MiniRow key={`${t.rrn || ''}${t.tran_date || ''}${t.tran_time || ''}${i}`} t={t} currency={semCurrency} onPress={() => setReceiptTxn(t)} />)
            )
          ) : loading && transactions.length === 0 ? (
            <SkeletonRows rows={3} />
          ) : recent.length === 0 ? (
            <EmptyState icon="statement" title="No transactions yet" sub="Your payments, transfers and deposits will show up here." />
          ) : (
            recent.map(t => <TxnRow key={t.id} t={t} currency={t.currency || accounts.find(a => a.id === t.account_id)?.currency || summary.currency} />)
          )}
        </View>
      </ScrollView>

      {/* the old app's two card dialogs, for Home's card */}
      <StatementReceipt txn={receiptTxn} onClose={() => setReceiptTxn(null)} />
      <CardUnmaskSheet visible={unmaskOpen} profile={semProfile} card={homeCard} onClose={() => setUnmaskOpen(false)} />
      <TransactionPinSheet
        visible={pinOpen}
        profile={semProfile}
        card={homeCard}
        makeDefault={picked.zeroIndex}
        onClose={() => setPinOpen(false)}
        onDone={() => {
          setPinOpen(false);
          dispatch(loadSemProfile());
        }}
      />
    </SafeAreaView>
  );
}

/** One row of the card's mini statement (old MiniStatementAdapter: type/name, counterparty, date·time, amount, result). */
function MiniRow({ t, currency, onPress }: { t: MiniTxn; currency: string; onPress: () => void }) {
  const ok = String(t.resp_code ?? '') === '00' || String(t.resp_code ?? '') === '0' || !t.resp_code;
  const title = String(t.txn_name || t.txn_type || t.txn_category || 'Transaction').replace(/_/g, ' ');
  const who = String(t.to_cust_name || t.term_loc || '').trim();
  const d = String(t.tran_date || t.local_date || '').replace(/\D/g, '');
  const tm = String(t.tran_time || t.local_time || '').replace(/\D/g, '');
  const date = d.length === 8 ? `${d.slice(6, 8)}/${d.slice(4, 6)}/${d.slice(0, 4)}` : d.length === 4 ? `${d.slice(2, 4)}/${d.slice(0, 2)}` : d;
  const time = tm.length >= 4 ? `${tm.slice(0, 2)}:${tm.slice(2, 4)}` : tm;
  const amount = Number(t.txn_amount);
  return (
    <TouchableOpacity style={styles.miniRow} onPress={onPress} activeOpacity={0.8} accessibilityRole="button">
      <View style={[styles.miniIcon, { backgroundColor: ok ? '#E3EEFF' : '#FDE3E3' }]}>
        <Icon name={ok ? 'card' : 'alert'} size={18} color={ok ? BLUE : colors.error} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.miniTitle} numberOfLines={1}>{title}</Text>
        <Text style={styles.miniSub} numberOfLines={1}>{[who, [date, time].filter(Boolean).join(' · ')].filter(Boolean).join(' · ')}</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={styles.miniAmount}>{Number.isFinite(amount) ? fmt(amount, currency) : String(t.txn_amount || '')}</Text>
        {!ok ? <Text style={styles.miniFail} numberOfLines={1}>{String(t.resp_desc || 'Declined')}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

const HEADER_H = 212;

/** The highest badge tier the server lists for the customer (any category), else null. */
function bestTier(p: GamiProfile | null) {
  let best = -1;
  for (const b of p?.badges ?? []) {
    const i = TIERS.findIndex(x => x.key === String((b as any)?.tier || '').toLowerCase());
    if (i > best) best = i;
  }
  return best >= 0 ? TIERS[best] : null;
}

const styles = StyleSheet.create({
  activate: { position: 'absolute', alignSelf: 'center', top: '50%', marginTop: -4, paddingHorizontal: 22, height: 32, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', elevation: 4 },
  activateText: { color: '#fff', fontSize: 12.5, fontWeight: '800' },
  miniRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, backgroundColor: colors.surface, borderRadius: 16, padding: spacing.m, marginTop: spacing.s },
  miniIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  miniTitle: { fontSize: 13.5, fontWeight: '700', color: NAVY, textTransform: 'capitalize' },
  miniSub: { fontSize: 11.5, color: '#6B7A99', marginTop: 2 },
  miniAmount: { fontSize: 14, fontWeight: '800', color: NAVY },
  miniFail: { fontSize: 10.5, color: colors.error, fontWeight: '600', marginTop: 2, maxWidth: 120 },
  safe: { flex: 1, backgroundColor: '#2A78FF' },
  scroll: { backgroundColor: '#EEF3FF' },
  body: { paddingBottom: spacing.giant2 },

  headerBg: { position: 'absolute', top: 0, left: 0, right: 0, height: HEADER_H, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' },
  headerGrad: { flex: 1 },
  headerGlow1: { position: 'absolute', right: -60, top: -40, width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(255,255,255,0.16)' },
  headerGlow2: { position: 'absolute', left: -40, top: 90, width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(255,255,255,0.10)' },

  topBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingTop: spacing.ml },
  logo: { width: 100, height: 40 },
  logoCompact: { width: 88, height: 35 },
  search: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.92)', paddingHorizontal: spacing.base },
  searchText: { flex: 1, color: '#6B7A99', fontSize: 13 },
  // the reference's bell: solid white glyph in a translucent disc with a red unread dot
  bell: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  locale: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', gap: 1 },
  localeText: { color: colors.onPrimary, fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
  badge: { position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 4.5, backgroundColor: '#FF3B30', borderWidth: 1.5, borderColor: '#2A78FF' },

  profileRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.ms, marginTop: spacing.base, paddingHorizontal: 2 },
  hello: { fontSize: 16, fontWeight: '800', color: NAVY, letterSpacing: -0.3 },
  greet: { fontSize: 11.5, color: '#2B3A5C', marginTop: 1 },
  tier: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: NAVY, borderRadius: 12, paddingVertical: 6, paddingLeft: 7, paddingRight: 7, maxWidth: '44%', flexShrink: 1 },
  tierIcon: { width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(244,180,0,0.18)', alignItems: 'center', justifyContent: 'center' },
  tierText: { flexShrink: 1, minWidth: 0 },
  tierLabel: { color: '#F4B400', fontSize: 9.5, fontWeight: '800' },
  tierPts: { color: colors.onPrimary, fontSize: 10.5, fontWeight: '700' },

  wallet: { backgroundColor: colors.surface, borderRadius: 20, paddingHorizontal: spacing.ml, paddingVertical: spacing.m, marginTop: spacing.m },
  walletHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.s },
  walletLabelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  walletLabel: { fontSize: 13, color: NAVY, fontWeight: '600' },
  walletValue: { fontSize: 24, fontWeight: '800', color: NAVY, marginTop: 2, letterSpacing: -0.5 },
  addMoney: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#E3EEFF', borderRadius: 12, paddingHorizontal: 12, height: 34 },
  addMoneyText: { color: BLUE, fontSize: 12, fontWeight: '800' },
  walletActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.m },
  walletAction: { width: '19%', alignItems: 'center' },
  walletActionIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  walletActionArt: { width: 30, height: 30 },
  walletActionSend: { shadowColor: BLUE, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  walletActionLabel: { fontSize: 10.5, color: NAVY, marginTop: 5, fontWeight: '600', textAlign: 'center' },

  bank: { flexDirection: 'row', alignItems: 'center', gap: spacing.ms, backgroundColor: colors.surface, borderRadius: 18, paddingHorizontal: spacing.m, paddingVertical: spacing.ms, marginTop: spacing.m },
  bankIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: '#3B8BFF', alignItems: 'center', justifyContent: 'center' },
  bankTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bankTitle: { fontSize: 13.5, fontWeight: '800', color: NAVY },
  newPill: { backgroundColor: '#17B26A', borderRadius: 9, paddingHorizontal: 7, paddingVertical: 1.5 },
  newPillText: { color: colors.onPrimary, fontSize: 9, fontWeight: '800' },
  bankSub: { fontSize: 11, color: '#1F2A44', marginTop: 1, fontWeight: '600', lineHeight: 14 },
  bankHint: { fontSize: 9.5, color: '#6B7A99', marginTop: 1, lineHeight: 11.5 },
  bankCta: { flexDirection: 'row', alignItems: 'center', gap: 1, backgroundColor: BLUE, borderRadius: 11, paddingHorizontal: 9, height: 32 },
  bankCtaText: { color: colors.onPrimary, fontSize: 11, fontWeight: '800' },

  cardStrip: { flexDirection: 'row', alignItems: 'center', gap: spacing.ms, backgroundColor: NAVY, borderRadius: 18, paddingHorizontal: spacing.ml, paddingVertical: spacing.ms, marginTop: spacing.m },
  cardStripBody: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.ms },
  cardStripLogo: { width: 48, height: 26 },
  cardStripTitle: { color: colors.onPrimary, fontSize: 13.5, fontWeight: '800' },
  cardStripNum: { color: 'rgba(255,255,255,0.8)', fontSize: 11, marginTop: 1, letterSpacing: 0.8 },
  cardStripBrands: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardStripUnion: { width: 34, height: 22 },
  // AppO Pay robot next to the network logos — on a white disc so it reads on navy
  cardStripBadge: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  cardStripEmblem: { width: 26, height: 26 },
  cardStripVisa: { width: 36, height: 14 },
  cardStripDivider: { width: 1, height: 18, backgroundColor: 'rgba(255,255,255,0.35)' },

  services: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: colors.surface, borderRadius: 18, paddingVertical: spacing.sm, paddingHorizontal: spacing.xs, marginTop: spacing.m },
  serviceIcon: { width: 46, height: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  serviceLabel: { fontSize: 9.5, color: NAVY, fontWeight: '600', textAlign: 'center', marginTop: 5, paddingHorizontal: 1 },

  promoScroll: { marginTop: spacing.m, borderRadius: 20 },
  promoRow: { gap: spacing.m },
  promo: { borderRadius: 16, overflow: 'hidden', backgroundColor: '#1D5FE8' },
  promoArt: { position: 'absolute', top: 0, right: 0 },
  promoBody: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.ml, paddingVertical: spacing.s, paddingRight: '40%' },
  promoTitle: { color: colors.onPrimary, fontSize: 17, fontWeight: '800', letterSpacing: -0.3 },
  promoSub: { color: 'rgba(255,255,255,0.92)', fontSize: 10.5, marginTop: 1 },
  promoCta: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: colors.surface, borderRadius: 9, paddingHorizontal: 11, height: 26, marginTop: spacing.s },
  promoCtaText: { color: BLUE, fontSize: 11, fontWeight: '800' },
  promoCtaArrow: { color: BLUE, fontSize: 12, fontWeight: '800' },
  promoBadge: { position: 'absolute', top: spacing.s, right: spacing.s, backgroundColor: BLUE, borderRadius: 11, paddingHorizontal: 9, paddingVertical: 5, alignItems: 'center', minWidth: 60, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  promoBadgeTop: { color: colors.onPrimary, fontSize: 8.5, fontWeight: '600' },
  promoBadgeMain: { color: colors.onPrimary, fontSize: 16, fontWeight: '800', lineHeight: 19 },
  promoBadgeBottom: { fontSize: 9.5, fontWeight: '800' },
  dots: { position: 'absolute', bottom: 5, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 4 },
  dot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: 'rgba(255,255,255,0.55)' },
  dotOn: { width: 14, backgroundColor: colors.onPrimary },

  featHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xl, marginBottom: spacing.m },
  featTitle: { fontSize: 17, fontWeight: '800', color: NAVY, letterSpacing: -0.3 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  seeAllText: { fontSize: 13, color: BLUE, fontWeight: '700' },
  featRow: { gap: FEAT_GAP, paddingVertical: 4 },
  feat: { backgroundColor: colors.surface, borderRadius: 12, padding: 5 },
  featImg: { borderRadius: 9, backgroundColor: '#F1F4FA' },
  featName: { fontSize: 9.5, fontWeight: '700', color: NAVY, marginTop: 5 },
  featPriceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  featPrice: { fontSize: 10.5, fontWeight: '800', color: NAVY, flex: 1 },

  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.m },
  quickTile: { backgroundColor: colors.surface, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 4, alignItems: 'center', gap: 3 },
  quickIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { fontSize: 10.5, color: NAVY, textAlign: 'center', fontWeight: '700' },
  quickSub: { fontSize: 8.5, color: colors.textSecondary, textAlign: 'center' },
});
